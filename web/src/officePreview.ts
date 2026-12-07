import { Unzip, UnzipInflate, strFromU8 } from "fflate";

// Read document text locally. Limit the expanded XML, including files whose ZIP
// headers omit their expanded size.
export async function officePreview(blob: Blob, ext: string) {
  const documents = new Map<string, Document>();
  const decoder = new DOMParser();
  const wanted =
    ext === "docx"
      ? /^word\/document\.xml$/
      : ext === "pptx"
        ? /^ppt\/slides\/slide\d+\.xml$/
        : /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/;
  let expanded = 0;
  const zip = new Unzip((file) => {
    if (!wanted.test(file.name)) return;
    const chunks: Uint8Array[] = [];
    file.ondata = (err, bytes, final) => {
      if (err) throw err;
      expanded += bytes.length;
      if (expanded > 4 * 1024 * 1024)
        throw new Error("文档内容较多，请下载原件查看");
      chunks.push(bytes);
      if (final) {
        const xml = new Uint8Array(chunks.reduce((n, b) => n + b.length, 0));
        let offset = 0;
        for (const b of chunks) {
          xml.set(b, offset);
          offset += b.length;
        }
        documents.set(
          file.name,
          decoder.parseFromString(strFromU8(xml), "application/xml"),
        );
      }
    };
    file.start();
  });
  zip.register(UnzipInflate);
  const input = new Uint8Array(await blob.arrayBuffer());
  for (let i = 0; i < input.length; i += 2048)
    zip.push(input.subarray(i, i + 2048), i + 2048 >= input.length);
  const nodes = (root: Document | Element, name: string) =>
    Array.from(root.getElementsByTagNameNS("*", name));
  const strings = documents.get("xl/sharedStrings.xml");
  const shared = strings
    ? nodes(strings, "si").map((s) =>
        nodes(s, "t")
          .map((t) => t.textContent)
          .join(""),
      )
    : [];
  const sections: string[] = [];
  for (const [name, doc] of [...documents].sort(([a], [b]) =>
    a.localeCompare(b, "en", { numeric: true }),
  )) {
    if (ext === "xlsx" && name.includes("/worksheets/")) {
      sections.push("工作表 " + name.match(/(\d+)\.xml$/)?.[1]);
      for (const row of nodes(doc, "row"))
        sections.push(
          nodes(row, "c")
            .map((c) => {
              const v = nodes(c, "v")[0]?.textContent || "";
              const value =
                c.getAttribute("t") === "s"
                  ? shared[Number(v)]
                  : v ||
                    nodes(c, "t")
                      .map((t) => t.textContent)
                      .join("");
              return (c.getAttribute("r") || "") + "  " + (value || "");
            })
            .join("     "),
        );
    } else if (ext !== "xlsx") {
      if (ext === "pptx")
        sections.push("幻灯片 " + name.match(/(\d+)\.xml$/)?.[1]);
      for (const p of nodes(doc, "p"))
        sections.push(
          nodes(p, "t")
            .map((t) => t.textContent)
            .join(""),
        );
    }
  }
  return sections.join("\n").trim() || "文档中没有可预览的文字";
}
