// Page-space coords (for the full-height shapes canvas) vs viewport-space
// coords (for the fixed laser canvas), ported from whiteboard.tsx's
// getPagePos/getViewPos but generalized to the whole document instead of a
// known article container.

export function getPagePos(e: MouseEvent): [number, number] {
  return [e.clientX + window.scrollX, e.clientY + window.scrollY];
}

export function getViewPos(e: MouseEvent): [number, number] {
  return [e.clientX, e.clientY];
}
