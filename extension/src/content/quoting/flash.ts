// Scrolls to and flashes a citation — either a re-anchored text Range or a
// raw page-space rectangle for the PDF/image fallback (see CiteRef in
// shared/types.ts). Both render as absolutely-positioned divs in our shadow
// root instead of mutating the host page's DOM (no wrapping in <mark>) —
// safer on React/Vue-driven sites, and the only option at all for the
// positional case since there's no real DOM node to wrap.

import { getShadowRoot } from "../shadow-root";
import { findRange } from "./text-quote-selector";
import type { CiteRef } from "../../shared/types";

const FLASH_DURATION_MS = 2800;
const SCROLL_SETTLE_MS = 420;

type FlashRect = { top: number; left: number; width: number; height: number };

export function flashCite(ref: CiteRef): "flashed" | "not-found" {
  if (ref.kind === "pos") {
    const { x, y, w, h } = ref.selector;
    scrollToPageY(y);
    setTimeout(() => renderFlashRects([{ top: y, left: x, width: w, height: h }]), SCROLL_SETTLE_MS);
    return "flashed";
  }

  const range = findRange(ref.selector);
  if (!range) return "not-found";

  const rects = range.getClientRects();
  if (rects.length === 0) return "not-found";

  // Converted to absolute page-space right now, before scrollToPageY's
  // smooth-scroll animation runs — getClientRects() is viewport-relative,
  // so combining it with window.scrollY inside the delayed setTimeout below
  // used to mix a *pre-scroll* rect with the *post-scroll* offset, landing
  // the flash whever the page happened to scroll to rather than on the
  // actual text.
  const pageRects = Array.from(rects).map((r) => ({
    top: r.top + window.scrollY,
    left: r.left + window.scrollX,
    width: r.width,
    height: r.height,
  }));

  scrollToPageY(pageRects[0]!.top);
  setTimeout(() => renderFlashRects(pageRects), SCROLL_SETTLE_MS);
  return "flashed";
}

function scrollToPageY(pageY: number): void {
  const scrollTarget = document.createElement("div");
  scrollTarget.style.cssText = `position:absolute; top:${pageY - 100}px; left:0; height:1px; width:1px;`;
  document.body.appendChild(scrollTarget);
  scrollTarget.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => scrollTarget.remove(), 1000);
}

function renderFlashRects(rects: FlashRect[]): void {
  const root = getShadowRoot();
  const nodes: HTMLElement[] = [];
  for (const r of rects) {
    const div = document.createElement("div");
    div.className = "sd-cite-flash";
    div.style.top = `${r.top}px`;
    div.style.left = `${r.left}px`;
    div.style.width = `${r.width}px`;
    div.style.height = `${r.height}px`;
    root.appendChild(div);
    nodes.push(div);
  }
  setTimeout(() => nodes.forEach((n) => n.remove()), FLASH_DURATION_MS);
}
