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
  private scrollScheduled = false;
  // Live ranges from the last full render: repositioning on scroll only
  // needs fresh client rects, not another walk over the whole page's text.
  private ranges: Array<{ color: string; range: Range }> = [];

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
    onScrollOrResize((kind) => {
      if (kind === "resize") {
        scheduleRerender();
        return;
      }
      // Scrolling (the window or any inner region) only moves the rects.
      if (this.scrollScheduled) return;
      this.scrollScheduled = true;
      requestAnimationFrame(() => {
        this.scrollScheduled = false;
        this.layout();
      });
    });
    new ResizeObserver(scheduleRerender).observe(document.body);
  }

  loadInitial(highlights: Highlight[]): void {
    this.highlights = highlights;
    this.render();
  }

  /** Replace the whole highlight list after a re-fetch (re-signed-in, re-synced with the server). */
  reload(highlights: Highlight[]): void {
    this.loadInitial(highlights);
  }

  /** Highlights the selection — or, if it overlaps existing highlight(s), removes those instead (re-highlight to undo). */
  add(selector: TextQuoteSelector, color: string): void {
    const map = buildTextMap();
    const range = findRangeInMap(selector, map);
    if (range) {
      const overlapping = this.highlights.filter((h) => {
        const r = findRangeInMap(h.selector, map);
        return (
          r !== null &&
          range.compareBoundaryPoints(Range.START_TO_END, r) > 0 &&
          range.compareBoundaryPoints(Range.END_TO_START, r) < 0
        );
      });
      if (overlapping.length > 0) {
        this.highlights = this.highlights.filter((h) => !overlapping.includes(h));
        this.commit();
        return;
      }
    }
    this.highlights.push({ id: crypto.randomUUID(), selector, color });
    this.commit();
  }

  private commit(): void {
    this.render();
    this.onChange(this.highlights);
  }

  private render(): void {
    this.ranges = [];
    if (this.highlights.length > 0) {
      // Built once per render pass, not once per highlight: findRange() used
      // to re-walk and re-concatenate the whole page's text for every single
      // highlight.
      const map = buildTextMap();
      for (const h of this.highlights) {
        const range = findRangeInMap(h.selector, map);
        if (range) this.ranges.push({ color: h.color, range }); // not found: source text is gone, skip silently
      }
    }
    this.layout();
  }

  private layout(): void {
    while (this.layer.firstChild) this.layer.removeChild(this.layer.firstChild);
    for (const { color, range } of this.ranges) {
      for (const r of Array.from(range.getClientRects())) {
        const div = document.createElement("div");
        div.className = "sd-highlight";
        div.style.top = `${r.top + window.scrollY}px`;
        div.style.left = `${r.left + window.scrollX}px`;
        div.style.width = `${r.width}px`;
        div.style.height = `${r.height}px`;
        div.style.background = color;
        this.layer.appendChild(div);
      }
    }
  }
}
