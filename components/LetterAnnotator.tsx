"use client";

import { useEffect, useRef, useState } from "react";

interface LetterAnnotatorProps {
  imageSrc?: string;
  originalFileName?: string;
  onSaveSigned: (fileName: string, dataUrl: string, isOverlay?: boolean) => void;
  onDraftChange?: (hasDrawing: boolean, exportFn: () => string | null) => void;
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

  const isPdf = Boolean(imageSrc && imageSrc.startsWith("data:application/pdf"));

  function redrawCanvas() {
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
  }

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
    } else if (isPdf) {
      baseImageRef.current = null;
      canvas.width = 760;
      canvas.height = 520;
      redrawCanvas();
    } else {
      baseImageRef.current = null;
      canvas.width = 640;
      canvas.height = 220;
      redrawCanvas();
    }
  }, [imageSrc, isPdf]);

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
    notifyDraft(strokesRef.current.length > 0);
    redrawCanvas();
  }

  function handleUndo() {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    notifyDraft(strokesRef.current.length > 0);
    redrawCanvas();
  }

  function handleClear() {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    notifyDraft(false);
    redrawCanvas();
  }

  function handleSave() {
    if (!canvasRef.current || !hasDrawing) return;
    const baseName = (originalFileName || "request-letter.png").replace(
      /\.[^.]+$/,
      ""
    );
    onSaveSigned(
      `signed-${baseName}.png`,
      canvasRef.current.toDataURL("image/png"),
      isPdf
    );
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
          <button
            type="button"
            disabled={!hasDrawing}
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
            disabled={!hasDrawing}
            onClick={handleSave}
            className="cursor-pointer rounded-lg bg-[#111c2d] px-3.5 py-1 text-[11px] font-bold text-[#dca03a] hover:bg-[#1b2b44] disabled:cursor-not-allowed disabled:opacity-40"
          >
            ✓ Done
          </button>
        </div>
      </div>

      {isPdf ? (
        <div className="relative h-[52vh] w-full overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xs">
          <iframe
            src={imageSrc}
            title={originalFileName || "Request Letter PDF"}
            className="h-full w-full pointer-events-none"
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
