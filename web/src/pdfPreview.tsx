import { useEffect, useRef, useState } from "react";
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import workerURL from "pdfjs-dist/build/pdf.worker.min.mjs?url";
GlobalWorkerOptions.workerSrc = workerURL;

export default function PdfPreview({ blob }: { blob: Blob }) {
  const [doc, setDoc] = useState<PDFDocumentProxy>(),
    [page, setPage] = useState(1),
    [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    const loading = getDocument({
      url,
      cMapUrl: "/assets/pdf/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/assets/pdf/standard_fonts/",
      wasmUrl: "/assets/pdf/wasm/",
      maxImageSize: 32 * 1024 * 1024,
    });
    let active = true;
    loading.promise
      .then((pdf) => {
        if (active) setDoc(pdf);
      })
      .catch(() => {
        if (active) setError("此 PDF 无法预览，请下载原件查看");
      });
    return () => {
      active = false;
      void loading.destroy();
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  useEffect(() => {
    const node = canvas.current;
    if (!doc || !node) return;
    let active = true,
      render: RenderTask | undefined;
    doc
      .getPage(page)
      .then((p) => {
        if (!active) return;
        const bounds = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({
          scale: Math.min(2, 1600 / Math.max(bounds.width, bounds.height)),
        });
        node.width = Math.ceil(viewport.width);
        node.height = Math.ceil(viewport.height);
        render = p.render({ canvas: node, viewport });
        return render.promise;
      })
      .catch(() => {
        if (active) setError("此页无法预览，请下载原件查看");
      });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [doc, page]);
  if (error) return <p role="alert">{error}</p>;
  return (
    <div className="attPdf">
      {doc ? (
        <>
          <nav aria-label="PDF 翻页">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              上一页
            </button>
            <span>
              {page} / {doc.numPages}
            </span>
            <button
              disabled={page === doc.numPages}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </button>
          </nav>
          <canvas ref={canvas} aria-label={"第 " + page + " 页"} />
        </>
      ) : (
        "正在打开 PDF…"
      )}
    </div>
  );
}
