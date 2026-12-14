"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";

interface LetterAnnotatorProps {
  imageSrc?: string;
  originalFileName?: string;
  onSaveSigned: (
    fileName: string,
    dataUrl: string,
    isOverlay?: boolean
  ) => void | Promise<void>;
  onDraftChange?: (hasDrawing: boolean, exportFn: () => string | null) => void;
  initialSaved?: boolean;
}

const PEN_COLORS = [
  { label: "Blue", value: "#1d4ed8" },
  { label: "Black", value: "#0f172a" },
  { label: "Crimson", value: "#be123c" },
];

export default function LetterAnnotator({
  imageSrc,
  originalFileName,
  onSaveSigned,
  onDraftChange,
  initialSaved = false,
}: LetterAnnotatorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseImageRef = useRef<HTMLImageElement | null>(null);
  const strokesRef = useRef<
    Array<{ color: string; width: number; points: Array<{ x: number; y: number }> }>
  >([]);
  const activeStrokeRef = useRef<{
    color: string;
    width: number;
    points: Array<{ x: number; y: number }>;
  } | null>(null);

  const [penColor, setPenColor] = useState("#1d4ed8");
  const [penWidth, setPenWidth] = useState(3);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [pdfPageCount, setPdfPageCount] = useState(1);
  const [selectedPage, setSelectedPage] = useState(1);
  const [pdfPagePreviewUrl, setPdfPagePreviewUrl] = useState<string | null>(null);
  const [pdfPageAspect, setPdfPageAspect] = useState<number>(8.5 / 11);
  const [isEmbeddingPdf, setIsEmbeddingPdf] = useState(false);
  const [isSavedDone, setIsSavedDone] = useState(initialSaved);
  const pdfBytesRef = useRef<Uint8Array | null>(null);

  useEffect(() => {
    setIsSavedDone(initialSaved);
  }, [initialSaved]);

  const isPdf = Boolean(
    (imageSrc && imageSrc.startsWith("data:application/pdf")) ||
      (originalFileName && originalFileName.toLowerCase().endsWith(".pdf"))
  );

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (baseImageRef.current) {
      ctx.drawImage(baseImageRef.current, 0, 0, canvas.width, canvas.height);
    } else if (!isPdf) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
      ctx.fillStyle = "#64748b";
      ctx.font = "14px sans-serif";
      ctx.fillText("Admin Signature Pad", 20, 32);
    }

    const allStrokes = activeStrokeRef.current
      ? [...strokesRef.current, activeStrokeRef.current]
      : strokesRef.current;

    for (const stroke of allStrokes) {
      if (stroke.points.length < 2) continue;
      ctx.beginPath();
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.stroke();
    }
  }, [isPdf]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    strokesRef.current = [];
    activeStrokeRef.current = null;

    if (imageSrc && imageSrc.startsWith("data:image/")) {
      const img = new Image();
      img.onload = () => {
        baseImageRef.current = img;
        const maxW = 900;
        const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
        canvas.width = Math.max(300, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(200, Math.round(img.naturalHeight * scale));
        redrawCanvas();
      };
      img.src = imageSrc;
    } else if (isPdf && imageSrc) {
      baseImageRef.current = null;
      let cancelled = false;
      (async () => {
        try {
          const res = await fetch(imageSrc);
          const buf = await res.arrayBuffer();
          const bytes = new Uint8Array(buf);
          pdfBytesRef.current = bytes;
          const doc = await PDFDocument.load(bytes);
          const count = Math.max(1, doc.getPageCount());
          if (!cancelled) {
            setPdfPageCount(count);
            setSelectedPage((prev) => Math.min(Math.max(1, prev), count));
          }
        } catch {
          pdfBytesRef.current = null;
        }
      })();
      canvas.width = 850;
      canvas.height = 1100;
      redrawCanvas();
      return () => {
        cancelled = true;
      };
    } else {
      baseImageRef.current = null;
      canvas.width = 640;
      canvas.height = 220;
      redrawCanvas();
    }
  }, [imageSrc, isPdf, redrawCanvas]);

  useEffect(() => {
    if (!isPdf || !pdfBytesRef.current) {
      setPdfPagePreviewUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    (async () => {
      try {
        const srcDoc = await PDFDocument.load(pdfBytesRef.current!);
        const pageIdx = Math.min(
          Math.max(0, selectedPage - 1),
          srcDoc.getPageCount() - 1
        );
        const targetPage = srcDoc.getPage(pageIdx);
        const { width, height } = targetPage.getSize();
        const aspect = width > 0 && height > 0 ? width / height : 8.5 / 11;

        const singleDoc = await PDFDocument.create();
        const [copied] = await singleDoc.copyPages(srcDoc, [pageIdx]);
        singleDoc.addPage(copied);
        const singleBytes = await singleDoc.save();
        const blob = new Blob([new Uint8Array(singleBytes)], {
          type: "application/pdf",
        });
        objectUrl = URL.createObjectURL(blob);

        if (!cancelled) {
          setPdfPageAspect(aspect);
          setPdfPagePreviewUrl(objectUrl);
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.width = Math.round(width * 2) || 850;
            canvas.height = Math.round(height * 2) || 1100;
            strokesRef.current = [];
            activeStrokeRef.current = null;
            setHasDrawing(false);
            redrawCanvas();
          }
        }
      } catch {
        if (!cancelled) setPdfPagePreviewUrl(null);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isPdf, selectedPage, pdfPageCount, redrawCanvas]);

  function notifyDraft(nextHasDrawing: boolean) {
    setHasDrawing(nextHasDrawing);
    onDraftChange?.(nextHasDrawing, () => {
      if (!nextHasDrawing || !canvasRef.current) return null;
      return canvasRef.current.toDataURL("image/png");
    });
  }

  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasCoords(e);
    activeStrokeRef.current = {
      color: penColor,
      width: penWidth,
      points: [pt, { x: pt.x + 0.1, y: pt.y + 0.1 }],
    };
    redrawCanvas();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!activeStrokeRef.current) return;
    activeStrokeRef.current.points.push(getCanvasCoords(e));
    redrawCanvas();
  }

  function handlePointerUp() {
    if (!activeStrokeRef.current) return;
    strokesRef.current.push(activeStrokeRef.current);
    activeStrokeRef.current = null;
    setIsSavedDone(false);
    notifyDraft(strokesRef.current.length > 0);
    redrawCanvas();
  }

  function handleUndo() {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    setIsSavedDone(false);
    notifyDraft(strokesRef.current.length > 0);
    redrawCanvas();
  }

  function handleClear() {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setIsSavedDone(false);
    notifyDraft(false);
    redrawCanvas();
  }

  async function handleSave() {
    if (!canvasRef.current || !hasDrawing || isEmbeddingPdf || isSavedDone) return;
    setIsSavedDone(true);
    setIsEmbeddingPdf(true);
    redrawCanvas();
    const baseName = (originalFileName || "request-letter").replace(
      /\.[^.]+$/,
      ""
    );

    try {
      if (isPdf && pdfBytesRef.current) {
        const pdfDoc = await PDFDocument.load(pdfBytesRef.current);
        const pageIdx = Math.min(
          Math.max(0, selectedPage - 1),
          pdfDoc.getPageCount() - 1
        );
        const page = pdfDoc.getPage(pageIdx);
        const { width, height } = page.getSize();
        const sigDataUrl = canvasRef.current.toDataURL("image/png");
        const pngImage = await pdfDoc.embedPng(sigDataUrl);
        page.drawImage(pngImage, {
          x: 0,
          y: 0,
          width,
          height,
        });
        const signedBytes = await pdfDoc.save();
        let binary = "";
        for (let i = 0; i < signedBytes.length; i++) {
          binary += String.fromCharCode(signedBytes[i]);
        }
        const signedPdfDataUrl = `data:application/pdf;base64,${btoa(binary)}`;
        await onSaveSigned(`signed-${baseName}.pdf`, signedPdfDataUrl, false);
        return;
      }

      await onSaveSigned(
        `signed-${baseName}.png`,
        canvasRef.current.toDataURL("image/png"),
        isPdf
      );
    } finally {
      setIsEmbeddingPdf(false);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-600">
            Pen:
          </span>
          {PEN_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setPenColor(c.value)}
              title={c.label}
              style={{ backgroundColor: c.value }}
              className={`h-5 w-5 cursor-pointer rounded-full border-2 transition ${
                penColor === c.value
                  ? "scale-110 border-[#dca03a]"
                  : "border-white shadow-xs"
              }`}
            />
          ))}
          <select
            aria-label="Pen thickness"
            value={penWidth}
            onChange={(e) => setPenWidth(Number(e.target.value))}
            className="ml-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
          >
            <option value={2}>Thin</option>
            <option value={3}>Medium</option>
            <option value={5}>Bold</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPdf && pdfPageCount > 1 && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              <button
                type="button"
                disabled={selectedPage <= 1}
                onClick={() => setSelectedPage((p) => Math.max(1, p - 1))}
                className="cursor-pointer px-1 hover:text-[#b57917] disabled:opacity-40"
              >
                &larr;
              </button>
              <span>
                Page {selectedPage} / {pdfPageCount}
              </span>
              <button
                type="button"
                disabled={selectedPage >= pdfPageCount}
                onClick={() =>
                  setSelectedPage((p) => Math.min(pdfPageCount, p + 1))
                }
                className="cursor-pointer px-1 hover:text-[#b57917] disabled:opacity-40"
              >
                &rarr;
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={!hasDrawing || isEmbeddingPdf}
            onClick={handleUndo}
            className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Undo
          </button>
          <button
            type="button"
            disabled={!hasDrawing}
            onClick={handleClear}
            className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={!hasDrawing || isEmbeddingPdf || isSavedDone}
            onClick={handleSave}
            className="cursor-pointer rounded-lg bg-[#111c2d] px-3.5 py-1 text-[11px] font-bold text-[#dca03a] hover:bg-[#1b2b44] disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:opacity-70"
          >
            {isEmbeddingPdf ? "Saving..." : isSavedDone ? "✓ Saved" : "✓ Done"}
          </button>
        </div>
      </div>

      {isPdf ? (
        <div
          style={{ aspectRatio: String(pdfPageAspect) }}
          className="relative mx-auto max-h-[60vh] w-auto max-w-full overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xs"
        >
          <iframe
            src={
              pdfPagePreviewUrl
                ? `${pdfPagePreviewUrl}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`
                : `${imageSrc}#page=${selectedPage}&toolbar=0&navpanes=0&scrollbar=0&view=Fit`
            }
            title={originalFileName || "Request Letter PDF"}
            className="pointer-events-none h-full w-full border-0"
          />
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="absolute inset-0 h-full w-full cursor-crosshair touch-none bg-transparent"
          />
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="mx-auto max-h-[45vh] w-auto max-w-full cursor-crosshair touch-none rounded-lg border border-slate-300 bg-white shadow-xs"
        />
      )}
    </div>
  );
}
