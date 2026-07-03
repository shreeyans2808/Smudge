// Shared drag-with-clamp helper, ported from the reference implementation's
// startDrag() (post-detail-client.tsx). Used by sticky notes and the palette.
// Movement under 4px is treated as a click, not a drag.

export type DragOptions = {
  originX: number;
  originY: number;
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
    const maxX = opts.clampW != null ? document.documentElement.scrollWidth - opts.clampW : Infinity;
    const finalX = Math.max(0, Math.min(maxX, rawX));
    const finalY = Math.max(0, rawY);
    opts.onEnd(finalX, finalY);
  };

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
}
