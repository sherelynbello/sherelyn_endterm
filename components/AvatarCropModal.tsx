"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface AvatarCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onSave: (croppedDataUrl: string) => void;
}

const CROP_BOX_SIZE = 240;
const OUTPUT_SIZE = 320;

export default function AvatarCropModal({
  imageSrc,
  onCancel,
  onSave,
}: AvatarCropModalProps) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    null
  );
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const baseScale = naturalSize
    ? Math.max(CROP_BOX_SIZE / naturalSize.w, CROP_BOX_SIZE / naturalSize.h)
    : 1;
  const effectiveScale = baseScale * zoom;

  function clampOffset(x: number, y: number, scale: number) {
    if (!naturalSize) return { x, y };
    const maxX = Math.max(0, (naturalSize.w * scale - CROP_BOX_SIZE) / 2);
    const maxY = Math.max(0, (naturalSize.h * scale - CROP_BOX_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setOffset(
      clampOffset(
        dragStartRef.current.origX + dx,
        dragStartRef.current.origY + dy,
        effectiveScale
      )
    );
  }

  function handlePointerUp() {
    dragStartRef.current = null;
  }

  function handleConfirmCrop() {
    const img = imgRef.current;
    if (!img || !naturalSize) {
      onSave(imageSrc);
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      onSave(imageSrc);
      return;
    }

    const ratio = OUTPUT_SIZE / CROP_BOX_SIZE;
    const drawW = naturalSize.w * effectiveScale * ratio;
    const drawH = naturalSize.h * effectiveScale * ratio;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    onSave(canvas.toDataURL("image/jpeg", 0.9));
  }

  const content = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-crop-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[#111c2d] px-6 py-4 text-white">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-[#f0b84c] uppercase">
              Profile Photo Editor
            </p>
            <h3 id="avatar-crop-title" className="text-base font-bold">
              Crop &amp; Adjust Photo
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close cropper"
            className="cursor-pointer rounded-lg px-2 py-1 text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="p-6">
          <p className="mb-3 text-center text-xs text-slate-500">
            Drag to reposition and use the slider to zoom.
          </p>

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: CROP_BOX_SIZE, height: CROP_BOX_SIZE }}
            className="relative mx-auto cursor-grab overflow-hidden rounded-2xl border-2 border-[#dca03a] bg-slate-900 select-none active:cursor-grabbing"
          >
            {naturalSize && (
              <img
                src={imageSrc}
                alt="Crop preview"
                draggable={false}
                style={{
                  width: naturalSize.w * effectiveScale,
                  height: naturalSize.h * effectiveScale,
                  maxWidth: "none",
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
                className="pointer-events-none absolute top-1/2 left-1/2"
              />
            )}
          </div>

          <div className="mt-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Zoom</span>
              <span>{zoom.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => {
                const nextZoom = Number(e.target.value);
                setZoom(nextZoom);
                setOffset((prev) =>
                  clampOffset(prev.x, prev.y, baseScale * nextZoom)
                );
              }}
              className="w-full accent-[#dca03a]"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmCrop}
            className="cursor-pointer rounded-xl bg-[#dca03a] px-5 py-2 text-xs font-bold text-[#141926] hover:bg-[#c78d28]"
          >
            Save Cropped Photo
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(content, document.body);
}
