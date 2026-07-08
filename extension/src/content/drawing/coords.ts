// Page-space coords (for the full-height shapes canvas) vs viewport-space
// coords (for the fixed laser canvas), ported from whiteboard.tsx's
// getPagePos/getViewPos but generalized to the whole document instead of a
// known article container.
//
// "Page-space" here actually means scroll-container-relative content space
// when the page has one (see scroll-container.ts) — on sites like ChatGPT
// or Claude that scroll an inner <div> instead of the window, that's the
// only coordinate system stable across scrolling at all.

import { detectScrollContainer, toContentPos } from "../scroll-container";

export function getPagePos(e: MouseEvent): [number, number] {
  detectScrollContainer();
  return toContentPos(e.clientX, e.clientY);
}

export function getViewPos(e: MouseEvent): [number, number] {
  return [e.clientX, e.clientY];
}
