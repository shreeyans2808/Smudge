// Ported verbatim (algorithmically) from whiteboard.tsx's drawShape(), with
// eraser always using destination-out (arbitrary pages have no fixed
// background color to paint over, unlike the original's standalone canvas).

import { stripCiteTokens } from "../quoting/cite";
import { getCachedImage, ensureImageLoaded } from "./image-cache";
import type { LineShape, PenShape, WBShape } from "../../shared/types";

const ARROW_HEAD = 12;

// Draws just the newest segment of a pen/eraser stroke directly onto
// whatever's already on the canvas, instead of redrawing the whole path
// from the first point every frame. A freehand stroke's point list only
// grows, so redrawing it in full on every mousemove (as drawShape/pts.length
// loop does) costs more with every frame of a single stroke — for a long,
// sweeping scribble that adds up fast. Appending one segment at a time is
// O(1) per frame regardless of how long the stroke has gotten.
export function drawPenSegment(ctx: CanvasRenderingContext2D, shape: PenShape, x1: number, y1: number, x2: number, y2: number): void {
  ctx.save();
  ctx.globalCompositeOperation = shape.t === "eraser" ? "destination-out" : "source-over";
  ctx.strokeStyle = shape.color;
  ctx.lineWidth = shape.sz;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: WBShape, onImageLoaded?: () => void): void {
  ctx.save();

  if (shape.t === "image") {
    const img = getCachedImage(shape.src);
    if (img) {
      ctx.drawImage(img, shape.x, shape.y, shape.w, shape.h);
    } else if (onImageLoaded) {
      ensureImageLoaded(shape.src, onImageLoaded);
    }
    ctx.restore();
    return;
  }

  if (shape.t === "text") {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = shape.color;
    ctx.font = `${shape.fontSize}px sans-serif`;
    ctx.textBaseline = "top";
    const lines = stripCiteTokens(shape.text).split("\n");
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i]!, shape.x, shape.y + i * shape.fontSize * 1.4);
    }
    ctx.restore();
    return;
  }

  ctx.lineWidth = shape.sz;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (shape.t === "pen" || shape.t === "eraser") {
    ctx.globalCompositeOperation = shape.t === "eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle = shape.color;
    const { pts } = shape;
    if (!pts.length) {
      ctx.restore();
      return;
    }
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0]![0], pts[0]![1], shape.sz / 2, 0, Math.PI * 2);
      ctx.fillStyle = shape.color;
      if (shape.t === "eraser") ctx.globalCompositeOperation = "destination-out";
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
    ctx.stroke();
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = shape.color;
    if (shape.t === "line") {
      ctx.beginPath();
      ctx.moveTo(shape.x1, shape.y1);
      ctx.lineTo(shape.x2, shape.y2);
      ctx.stroke();
    } else if (shape.t === "arrow") {
      ctx.beginPath();
      ctx.moveTo(shape.x1, shape.y1);
      ctx.lineTo(shape.x2, shape.y2);
      ctx.stroke();
      const a = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
      ctx.beginPath();
      ctx.moveTo(shape.x2, shape.y2);
      ctx.lineTo(shape.x2 - ARROW_HEAD * Math.cos(a - Math.PI / 6), shape.y2 - ARROW_HEAD * Math.sin(a - Math.PI / 6));
      ctx.moveTo(shape.x2, shape.y2);
      ctx.lineTo(shape.x2 - ARROW_HEAD * Math.cos(a + Math.PI / 6), shape.y2 - ARROW_HEAD * Math.sin(a + Math.PI / 6));
      ctx.stroke();
    } else if (shape.t === "rect") {
      ctx.strokeRect(
        Math.min(shape.x1, shape.x2),
        Math.min(shape.y1, shape.y2),
        Math.abs(shape.x2 - shape.x1),
        Math.abs(shape.y2 - shape.y1),
      );
    } else if (shape.t === "ellipse") {
      const cx = (shape.x1 + shape.x2) / 2;
      const cy = (shape.y1 + shape.y2) / 2;
      const rx = Math.abs(shape.x2 - shape.x1) / 2;
      const ry = Math.abs(shape.y2 - shape.y1) / 2;
      if (rx > 0 && ry > 0) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function drawAllShapes(
  ctx: CanvasRenderingContext2D,
  shapes: WBShape[],
  width: number,
  height: number,
  onImageLoaded?: () => void,
): void {
  ctx.clearRect(0, 0, width, height);
  for (const shape of shapes) drawShape(ctx, shape, onImageLoaded);
}

/** Returns a copy of `shape` shifted by (dx, dy) in page space — used by the select/move tool. */
export function translateShape(shape: WBShape, dx: number, dy: number): WBShape {
  if (shape.t === "pen" || shape.t === "eraser") {
    return { ...shape, pts: shape.pts.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
  }
  if (shape.t === "text" || shape.t === "image") {
    return { ...shape, x: shape.x + dx, y: shape.y + dy };
  }
  const line = shape as LineShape;
  return { ...line, x1: line.x1 + dx, y1: line.y1 + dy, x2: line.x2 + dx, y2: line.y2 + dy };
}
