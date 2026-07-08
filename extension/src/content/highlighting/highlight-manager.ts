// Renders persistent highlight overlays. Like the cite flash, these are
// absolutely-positioned divs re-anchored via findRange() rather than DOM
// mutation of the host page — safe on React/Vue-driven sites, and it means
// a highlight surviving a page's own re-renders isn't our problem to solve.

import { getShadowRoot } from "../shadow-root";
import { buildTextMap, findRangeInMap } from "../quoting/text-quote-selector";
import { onScrollOrResize } from "../scroll-container";
import type { Highlight, TextQuoteSelector } from "../../shared/types";

// Trailing-edge, not just rAF-coalesced: a burst of many resize events in a
// row (e.g. a PDF appending its pages one at a time over a couple of
// seconds) used to re-render once per frame throughout the whole burst —
// and each re-render walks the entire page's text via buildTextMap() if any
// highlights exist, which is real cost to repeat dozens of times. Waiting
// until the burst actually settles means exactly one re-render instead.
const RESIZE_SETTLE_MS = 350;

export class HighlightManager {
  private highlights: Highlight[] = [];
  private layer: HTMLElement;
  private onChange: (highlights: Highlight[]) => void;
  private resizeTimer = 0;

  constructor(onChange: (highlights: Highlight[]) => void) {
    this.onChange = onChange;
    const root = getShadowRoot();
    this.layer = document.createElement("div");
    this.layer.id = "sd-highlights-layer";
    root.appendChild(this.layer);

    const scheduleRerender = () => {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => this.render(), RESIZE_SETTLE_MS);
    };
    // window "resize" only fires for actual viewport-size changes (e.g. a
    // scrollbar toggling on/off). It does NOT fire for ordinary page
    // reflow — and dragging a sticky note far enough can grow the page's
    // overall scrollable area, which can toggle a scrollbar, which shifts
    // the real page content without ever firing a resize event. A
    // ResizeObserver on the actual page content catches that case too, so
    // a highlight re-syncs to its text instead of staying frozen at a now
    // out-of-date pixel position. onScrollOrResize additionally covers a
    // detected inner scroll container's own scroll (see scroll-container.ts)
    // — getClientRects() is always accurate whenever render() actually
    // runs, the gap was only ever that nothing told us to re-run it when
    // that container (rather than the window) is what actually scrolled.
    onScrollOrResize(scheduleRerender);
    new ResizeObserver(scheduleRerender).observe(document.body);
  }

  loadInitial(highlights: Highlight[]): void {
    this.highlights = highlights;
    this.render();
  }

  add(selector: TextQuoteSelector, color: string): void {
    this.highlights.push({ id: crypto.randomUUID(), selector, color });
    this.commit();
  }

  private remove(id: string): void {
    this.highlights = this.highlights.filter((h) => h.id !== id);
    this.commit();
  }

  private commit(): void {
    this.render();
    this.onChange(this.highlights);
  }

  private render(): void {
    while (this.layer.firstChild) this.layer.removeChild(this.layer.firstChild);
    if (this.highlights.length === 0) return;

    // Built once per render pass, not once per highlight: findRange() used
    // to re-walk and re-concatenate the whole page's text for every single
    // highlight, which is wasted work (and a lot of short-lived string
    // garbage) once a page has more than a couple of highlights on it.
    const map = buildTextMap();
    for (const h of this.highlights) {
      const range = findRangeInMap(h.selector, map);
      if (!range) continue; // source text no longer found on this page — skip silently
      for (const r of Array.from(range.getClientRects())) {
        const div = document.createElement("div");
        div.className = "sd-highlight";
        div.style.top = `${r.top + window.scrollY}px`;
        div.style.left = `${r.left + window.scrollX}px`;
        div.style.width = `${r.width}px`;
        div.style.height = `${r.height}px`;
        div.style.background = h.color;
        div.title = "Click to remove highlight";
        div.addEventListener("click", (e) => {
          e.stopPropagation();
          this.remove(h.id);
        });
        this.layer.appendChild(div);
      }
    }
  }
}
