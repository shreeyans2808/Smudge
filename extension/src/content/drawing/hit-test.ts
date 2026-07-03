// Hit-testing and bounding boxes for the select/move tool: finds which
// committed shape(s) are under a point or inside a marquee rectangle.

import type { LineShape, WBShape } from "../../shared/types";

export type Rect = { x: number; y: number; w: number; h: number };

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const nearX = x1 + t * dx;
  const nearY = y1 + t * dy;
  return Math.hypot(px - nearX, py - nearY);
}

const MIN_PAD = 6;

/** Bounding box of a shape in page space, used for the select tool's outline and marquee intersection. */
export function getShapeBounds(shape: WBShape, ctx: CanvasRenderingContext2D): Rect {
  if (shape.t === "text") {
    ctx.save();
    ctx.font = `${shape.fontSize}px sans-serif`;
    const lines = shape.text.split("\n");
    let maxWidth = 0;
    for (const line of lines) maxWidth = Math.max(maxWidth, ctx.measureText(line).width);
    ctx.restore();
    return { x: shape.x, y: shape.y, w: maxWidth, h: lines.length * shape.fontSize * 1.4 };
  }
  if (shape.t === "image") {
    return { x: shape.x, y: shape.y, w: shape.w, h: shape.h };
  }
  if (shape.t === "pen" || shape.t === "eraser") {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of shape.pts) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    if (!shape.pts.length) return { x: 0, y: 0, w: 0, h: 0 };
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  const line = shape as LineShape;
  const minX = Math.min(line.x1, line.x2);
  const minY = Math.min(line.y1, line.y2);
  return { x: minX, y: minY, w: Math.abs(line.x2 - line.x1), h: Math.abs(line.y2 - line.y1) };
}

function hitTestOne(shape: WBShape, x: number, y: number, ctx: CanvasRenderingContext2D): boolean {
  if (shape.t === "text" || shape.t === "image") {
    const b = getShapeBounds(shape, ctx);
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  if (shape.t === "pen" || shape.t === "eraser") {
    const pad = Math.max(MIN_PAD, shape.sz / 2 + 3);
    if (shape.pts.length === 1) {
      const [px, py] = shape.pts[0]!;
      return Math.hypot(x - px, y - py) <= pad;
    }
    for (let i = 1; i < shape.pts.length; i++) {
      const [x1, y1] = shape.pts[i - 1]!;
      const [x2, y2] = shape.pts[i]!;
      if (distToSegment(x, y, x1, y1, x2, y2) <= pad) return true;
    }
    return false;
  }

  const pad = Math.max(MIN_PAD, shape.sz / 2 + 3);
  if (shape.t === "line" || shape.t === "arrow") {
    return distToSegment(x, y, shape.x1, shape.y1, shape.x2, shape.y2) <= pad;
  }
  // rect/ellipse: generous bounding-box hit (both are typically unfilled
  // outlines, so testing just the border would be fiddly for little gain).
  const b = getShapeBounds(shape, ctx);
  return x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
}

export function hitTestShape(shapes: WBShape[], x: number, y: number, ctx: CanvasRenderingContext2D): WBShape | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i]!;
    if (hitTestOne(s, x, y, ctx)) return s;
  }
  return null;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
