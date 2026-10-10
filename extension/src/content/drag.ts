// Shared drag-with-clamp helper, ported from the reference implementation's
// startDrag() (post-detail-client.tsx). Used by sticky notes and the palette.
// Movement under 4px is treated as a click, not a drag.

import { contentWidth } from "./scroll-container";
import type { Anchor } from "../shared/types";

export type DragOptions = {
  originX: number;
  originY: number;
  anchor?: Anchor; // scroll region the origin is relative to (see scroll-container.ts)
  clampW?: number; // if set, clamps final x to [0, scrollWidth - clampW]
  onMove: (dx: number, dy: number) => void;
  onEnd: (finalX: number, finalY: number) => void;
  onClickInstead?: () => void;
};

export function startDrag(e: MouseEvent, opts: DragOptions): void {
  e.preventDefault();
  const startX = e.clientX;
  const startY = e.clientY;
  let moved = false;

  const onMouseMove = (ev: MouseEvent) => {
    if (!moved && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) {
      moved = true;
    }
    if (moved) opts.onMove(ev.clientX - startX, ev.clientY - startY);
  };

  const onMouseUp = (ev: MouseEvent) => {
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
    if (!moved) {
      opts.onClickInstead?.();
      return;
    }
    const rawX = opts.originX + (ev.clientX - startX);
    const rawY = opts.originY + (ev.clientY - startY);
    // originX/Y (and so rawX/Y) are in content space (see scroll-container.ts)
    // — on a page where that's an inner container rather than the document,
    // the clamp bound needs to be that container's own scrollWidth, not the
    // document's (which is usually just one viewport wide on those pages).
    const scrollWidth = contentWidth(opts.anchor);
    const maxX = opts.clampW != null ? scrollWidth - opts.clampW : Infinity;
    const finalX = Math.max(0, Math.min(maxX, rawX));
    const finalY = Math.max(0, rawY);
    opts.onEnd(finalX, finalY);
  };

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
}
