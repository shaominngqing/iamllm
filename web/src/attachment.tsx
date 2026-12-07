import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./attachment.css";

const PdfPreview = lazy(() => import("./pdfPreview"));

export function encodeFile(
  file: File,
): Promise<{ name: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({ name: file.name, data: String(reader.result).split(",")[1] });
    reader.onerror = () => reject(new Error("无法读取附件，请重新选择"));
    reader.readAsDataURL(file);
  });
}

type Props = {
  name: string;
  image?: boolean;
  file?: File;
  src?: string;
  load?: (src: string) => Promise<Blob>;
};

export function Attachment({ name, image = false, file, src, load }: Props) {
  const [open, setOpen] = useState(false),
    [blob, setBlob] = useState<Blob>(),
    [url, setURL] = useState(""),
    [error, setError] = useState(""),
    [text, setText] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const ext = name.toLowerCase().split(".").pop() || "";
  const mime = (file?.type || blob?.type || "").split(";")[0];
  const picture =
    image ||
    /^(image\/(jpeg|png|gif|webp|avif|bmp|svg\+xml))$/.test(mime) ||
    /^(jpe?g|png|webp|gif|avif|bmp|svg)$/.test(ext);
  const direct = src && !load && !file ? src : "";
  const office = /^(docx|xlsx|pptx)$/.test(ext);
  const plain =
    mime.startsWith("text/") ||
    /^(txt|md|csv|tsv|json|xml|log|yaml|yml|html?|css|js|ts|py|go|sql|ini|toml|sh|swift|dart)$/.test(
      ext,
    );
  const pdf = mime === "application/pdf" || ext === "pdf";
  const audio =
    mime.startsWith("audio/") || /^(mp3|wav|m4a|ogg|aac|flac)$/.test(ext);
  const video = mime.startsWith("video/") || /^(mp4|mov|webm|m4v)$/.test(ext);
  const needed = open || picture;
  useEffect(() => {
    if (!needed || blob) return;
    let active = true;
    setError("");
    if (file) setBlob(file);
    else if (src && load)
      load(src)
        .then((b) => {
          if (active) setBlob(b);
        })
        .catch(() => {
          if (active) setError("附件加载失败，请关闭后重试");
        });
    return () => {
      active = false;
    };
  }, [file, src, load, needed, blob]);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setURL(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  useEffect(() => {
    if (!open || !blob || picture || (!office && !plain)) return;
    let active = true;
    setText("");
    const reading = office
      ? import("./officePreview").then((m) => m.officePreview(blob, ext))
      : blob
          .slice(0, 256 * 1024)
          .text()
          .then(
            (s) => s + (blob.size > 256 * 1024 ? "\n… 下载可查看全文" : ""),
          );
    reading
      .then((s) => {
        if (active) setText(s || "空文件");
      })
      .catch(() => {
        if (active) setError("无法提取文字，请下载原件查看");
      });
    return () => {
      active = false;
    };
  }, [open, blob, office, plain, picture, ext]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const source = direct || url;
  return (
    <>
      <button
        type="button"
        className={picture ? "attThumb" : "attFile"}
        aria-label={"预览 " + name}
        onClick={() => setOpen(true)}
      >
        {picture && source ? (
          <img src={source} alt={name} />
        ) : picture ? (
          "图片"
        ) : (
          <>
            <span aria-hidden="true">▤</span> {name}
          </>
        )}
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="attDialog"
            aria-label={name}
            onClose={() => setOpen(false)}
            onClick={(e) => {
              if (e.target === dialog.current) dialog.current?.close();
            }}
          >
            <section>
              <header>
                <strong>{name}</strong>
                {source && (
                  <a href={source} download={name}>
                    下载
                  </a>
                )}
                <button
                  autoFocus
                  onClick={() => dialog.current?.close()}
                  aria-label="关闭预览"
                >
                  关闭
                </button>
              </header>
              <div className="attBody">
                {error ? (
                  <p role="alert">{error}</p>
                ) : !source ? (
                  <p>正在读取附件…</p>
                ) : picture ? (
                  <img
                    src={source}
                    alt={name}
                    onError={() =>
                      setError("浏览器无法显示此图片，请下载原件查看")
                    }
                  />
                ) : pdf && blob ? (
                  <Suspense fallback="正在打开 PDF…">
                    <PdfPreview blob={blob} />
                  </Suspense>
                ) : audio ? (
                  <audio controls src={source} />
                ) : video ? (
                  <video controls playsInline src={source} />
                ) : office || plain ? (
                  <pre>{text || "正在读取文字…"}</pre>
                ) : (
                  <p>此格式可下载后用本机应用打开。</p>
                )}
              </div>
            </section>
          </dialog>,
          document.body,
        )}
    </>
  );
}
