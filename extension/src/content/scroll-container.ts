// Chat-style SPAs (ChatGPT, Claude, and similar) commonly lock html/body
// (`overflow: hidden`) and scroll one big inner <div> instead — the window
// itself never scrolls at all. Everything in this extension (sticky notes,
// the drawing canvas, cite-flash) was built assuming window.scrollX/Y is
// "how far the page has scrolled," which is simply always 0 on those sites;
// anything positioned that way stays visually frozen in place while the
// real content scrolls underneath it. This module detects the actual
// scrolling element (falling back to the window when the page scrolls
// normally, which is the common case and needs no special handling) and
// gives callers a single place to convert between screen coordinates and a
// stable "content space" that follows whichever one is real.

let container: HTMLElement | null = null;
let detected = false;
const callbacks = new Set<() => void>();

function isScrollable(el: Element): boolean {
  const style = getComputedStyle(el);
  return (
    (style.overflowY === "auto" || style.overflowY === "scroll") &&
    el.scrollHeight > el.clientHeight + 4
  );
}

/**
 * Walks up from `el` to find its nearest actually-scrollable ancestor —
 * unlike the single cached container above (one detected "main" scroll
 * area for the whole page), this answers "what should scrolling right
 * here, right now, actually move" for an arbitrary point, which can be a
 * different, more-nested scrollable region (a chat pane inside a sidebar
 * inside a scrolling page, for instance).
 */
export function findScrollableAncestor(el: Element | null): HTMLElement | null {
  while (el && el !== document.body && el !== document.documentElement) {
    if (isScrollable(el)) return el as HTMLElement;
    el = el.parentElement;
  }
  return null;
}

function pageActuallyScrolls(): boolean {
  const root = document.scrollingElement || document.documentElement;
  return root.scrollHeight > root.clientHeight + 4;
}

// Safe to call as often as you like (on every mousemove, for instance) —
// it's a no-op after the first successful detection, and deliberately
// skips looking any further once the page turns out to scroll normally.
export function detectScrollContainer(): void {
  if (detected) return;
  if (pageActuallyScrolls()) {
    detected = true;
    return;
  }
  // No specific interaction point to start from (this can fire before any
  // mouse event, e.g. right after bootstrap) — probing the viewport center
  // finds whatever's actually filling the screen, which for these SPAs is
  // reliably the scrolling chat/content container itself.
  let el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  while (el && el !== document.documentElement) {
    if (isScrollable(el)) {
      container = el as HTMLElement;
      detected = true;
      container.addEventListener("scroll", fireAll, { passive: true });
      fireAll();
      return;
    }
    el = el.parentElement;
  }
}

function fireAll(): void {
  for (const cb of callbacks) cb();
}

/** Fires on window scroll/resize, and on the detected container's own scroll once one is found. */
export function onScrollOrResize(cb: () => void): void {
  callbacks.add(cb);
  window.addEventListener("scroll", cb, { passive: true });
  window.addEventListener("resize", cb);
}

export function getScrollContainer(): HTMLElement | null {
  return container;
}

// "Content space": distance from the top-left of the container's full
// scrollable content, independent of its current scroll position — the
// same idea as page-space for the window (distance from the top of the
// document, independent of window scroll), just anchored to the inner
// container when one exists instead of always assuming the window.
export function toContentPos(clientX: number, clientY: number): [number, number] {
  if (!container) return [clientX + window.scrollX, clientY + window.scrollY];
  const rect = container.getBoundingClientRect();
  return [container.scrollLeft + (clientX - rect.left), container.scrollTop + (clientY - rect.top)];
}

/** The inverse of toContentPos: a stored content-space position's current viewport-relative position. */
export function contentPosToViewport(x: number, y: number): [number, number] {
  if (!container) return [x - window.scrollX, y - window.scrollY];
  const rect = container.getBoundingClientRect();
  return [rect.left + (x - container.scrollLeft), rect.top + (y - container.scrollTop)];
}

// Like contentPosToViewport, but taken one step further into document
// space (i.e. what a position:absolute element's own left/top CSS values
// need to be) — for plain DOM elements positioned relative to the whole
// document rather than drawn per-frame onto a viewport-sized canvas.
export function contentPosToDocument(x: number, y: number): [number, number] {
  const [vx, vy] = contentPosToViewport(x, y);
  return [vx + window.scrollX, vy + window.scrollY];
}

// Drop-in replacements for window.scrollX/Y in any math of the form
// `clientX + window.scrollX` — equivalent to toContentPos's X component
// alone, for call sites that only need the offset itself (the drawing
// canvas's transform math, mainly).
export function effectiveScrollX(): number {
  if (!container) return window.scrollX;
  return container.scrollLeft - container.getBoundingClientRect().left;
}

export function effectiveScrollY(): number {
  if (!container) return window.scrollY;
  return container.scrollTop - container.getBoundingClientRect().top;
}
