// Many sites (ChatGPT, Gemini, Claude, Slack, Notion, ...) lock html/body
// and scroll one or more inner <div>s instead of the window — and several
// of those regions can scroll independently of each other (a sidebar, a
// chat pane, a code block). Everything we draw or pin to a page has to
// follow the specific region it was made in, not just "the window".
//
// Each note/shape therefore carries an `anchor` naming its scroll region:
//   "w"        the window itself (normal pages)
//   "s:<path>" an inner scrollable element, found again later via querySelector
//   undefined  legacy items from before anchors existed: the page's single
//              "primary" scroll area (detected lazily, see below)
//
// A "space" is the mapping for one anchor: content position (x, y) shows up
// at viewport position (x - ox, y - oy), clipped to the region's visible rect.

import type { Anchor } from "../shared/types";

export type Rect = { x: number; y: number; w: number; h: number };
export type Space = { ox: number; oy: number; clip: Rect };

let container: HTMLElement | null = null;
let containerKey: string | null = null;
let detected = false;
let lastAttempt = 0;
const callbacks = new Set<(kind: "scroll" | "resize") => void>();
let listening = false;

function isScrollable(el: Element): boolean {
  const style = getComputedStyle(el);
  const y = (style.overflowY === "auto" || style.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 4;
  const x = (style.overflowX === "auto" || style.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 4;
  return y || x;
}

/**
 * Walks up from `el` to find its nearest actually-scrollable ancestor
 * (including `el` itself). Answers "what scrolls when you scroll right
 * here" for an arbitrary point.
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

/** Stable-ish CSS path for an element, re-resolvable with querySelector. */
function keyFor(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (cur.id && document.querySelectorAll(`#${CSS.escape(cur.id)}`).length === 1) {
      parts.unshift(`#${CSS.escape(cur.id)}`);
      return `s:${parts.join(" > ")}`;
    }
    const parent: Element | null = cur.parentElement;
    const idx = parent ? Array.prototype.indexOf.call(parent.children, cur) + 1 : 1;
    parts.unshift(`${cur.tagName.toLowerCase()}:nth-child(${idx})`);
    cur = parent;
  }
  return `s:body > ${parts.join(" > ")}`;
}

function resolveKey(anchor: string): HTMLElement | null {
  try {
    return document.querySelector<HTMLElement>(anchor.slice(2));
  } catch {
    return null;
  }
}

// ---------- Legacy "primary" container (anchor === undefined) ----------

// Safe to call as often as you like: a no-op once detected, and throttled
// while nothing is found yet (SPAs often render their scroller after load).
export function detectScrollContainer(): void {
  if (container && !container.isConnected) {
    container = null;
    containerKey = null;
    detected = false;
  }
  if (detected) return;
  const now = Date.now();
  if (now - lastAttempt < 400) return;
  lastAttempt = now;
  if (pageActuallyScrolls()) {
    detected = true;
    return;
  }
  // Probing the viewport center finds whatever fills the screen, which for
  // these SPAs is reliably the main scrolling content region.
  const el = elementBelowOverlay(window.innerWidth / 2, window.innerHeight / 2);
  const found = findScrollableAncestor(el);
  if (found) {
    container = found;
    containerKey = keyFor(found);
    detected = true;
    fireAll("scroll");
  }
}

export function getScrollContainer(): HTMLElement | null {
  detectScrollContainer();
  return container;
}

/** Anchor key of the legacy primary container, or null if the window is the primary scroller. */
export function getPrimaryAnchor(): string | null {
  detectScrollContainer();
  return containerKey;
}

// ---------- Events ----------

function fireAll(kind: "scroll" | "resize"): void {
  for (const cb of callbacks) cb(kind);
}

/**
 * Fires on window scroll/resize AND on the scroll of any inner element
 * (scroll events don't bubble, but a capturing listener on document sees
 * every one of them — so any region, however nested, is covered).
 */
export function onScrollOrResize(cb: (kind: "scroll" | "resize") => void): void {
  callbacks.add(cb);
  if (listening) return;
  listening = true;
  document.addEventListener("scroll", () => fireAll("scroll"), { capture: true, passive: true });
  window.addEventListener("resize", () => fireAll("resize"));
}

// ---------- Region lookup ----------

function elementBelowOverlay(x: number, y: number): Element | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.id === "smudge-host" || el.closest("#smudge-host")) continue;
    return el;
  }
  return null;
}

/** The anchor for whatever is under a viewport point: its nearest scrollable region, else the window. */
export function anchorAt(clientX: number, clientY: number): string {
  const region = findScrollableAncestor(elementBelowOverlay(clientX, clientY));
  return region ? keyFor(region) : "w";
}

function viewportRect(): Rect {
  return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
}

function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

function spaceOfElement(el: HTMLElement): Space {
  const r = el.getBoundingClientRect();
  return {
    ox: el.scrollLeft - r.left,
    oy: el.scrollTop - r.top,
    clip: intersect({ x: r.left, y: r.top, w: r.width, h: r.height }, viewportRect()),
  };
}

const WINDOW_SPACE = (): Space => ({ ox: window.scrollX, oy: window.scrollY, clip: viewportRect() });

/** The coordinate space for an anchor, or null when its region can't be found on this page right now. */
export function getSpace(anchor: Anchor): Space | null {
  if (anchor === "w") return WINDOW_SPACE();
  if (anchor === undefined) {
    detectScrollContainer();
    return container ? spaceOfElement(container) : WINDOW_SPACE();
  }
  const el = resolveKey(anchor);
  return el && el.isConnected ? spaceOfElement(el) : null;
}

function spaceOrWindow(anchor: Anchor): Space {
  return getSpace(anchor) ?? WINDOW_SPACE();
}

// "Content space": position within the anchor's full scrollable content,
// independent of its current scroll offset.
export function toContentPos(clientX: number, clientY: number, anchor?: Anchor): [number, number] {
  const s = spaceOrWindow(anchor);
  return [clientX + s.ox, clientY + s.oy];
}

/** The inverse of toContentPos. */
export function contentPosToViewport(x: number, y: number, anchor?: Anchor): [number, number] {
  const s = spaceOrWindow(anchor);
  return [x - s.ox, y - s.oy];
}

// One step further into document space (what a position:absolute element's
// own left/top need to be, since our host sits at the document origin).
export function contentPosToDocument(x: number, y: number, anchor?: Anchor): [number, number] {
  const [vx, vy] = contentPosToViewport(x, y, anchor);
  return [vx + window.scrollX, vy + window.scrollY];
}

export function effectiveScrollX(anchor?: Anchor): number {
  return spaceOrWindow(anchor).ox;
}

export function effectiveScrollY(anchor?: Anchor): number {
  return spaceOrWindow(anchor).oy;
}

/** Whether a viewport point lies inside the anchor's visible region. */
export function pointInRegion(anchor: Anchor, clientX: number, clientY: number): boolean {
  const s = getSpace(anchor);
  if (!s) return false;
  const c = s.clip;
  return clientX >= c.x && clientX <= c.x + c.w && clientY >= c.y && clientY <= c.y + c.h;
}

/** Scrollable width of the anchor's content (for clamping drags). */
export function contentWidth(anchor?: Anchor): number {
  if (anchor === "w") return document.documentElement.scrollWidth;
  if (anchor === undefined) return getScrollContainer()?.scrollWidth ?? document.documentElement.scrollWidth;
  return resolveKey(anchor)?.scrollWidth ?? document.documentElement.scrollWidth;
}
