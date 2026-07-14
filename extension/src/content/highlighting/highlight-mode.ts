// Toggled on/off via a button on the side toolbar (see side-toolbar.ts) —
// while on, selecting text anywhere on the page shows a small floating
// color picker right next to it; pick a color to highlight, or ignore it
// and the popup just goes away on the next click/selection change. Off by
// default (and reset to off on every fresh page load, same as the side
// toolbar itself), so plain text selection behaves normally until you
// explicitly turn it on for that page.

import { getShadowRoot } from "../shadow-root";
import { encodeCurrentSelection } from "../quoting/text-quote-selector";
import { isCitePicking } from "../quoting/cite-pick";
import { attachTooltip } from "../ui/tooltip";
import { HIGHLIGHT_COLORS } from "../../shared/types";
import type { TextQuoteSelector } from "../../shared/types";

// Some sites show their own floating UI on a text selection too — ChatGPT's
// "reply to this" button is the obvious example — positioned the same way
// ours is, just above the selection, which collides with our own popup if
// nothing accounts for it. There's no way to know about a specific site's
// markup in advance, so this looks for a small floating element sitting
// near the selection that clearly isn't ours and isn't the selected text's
// own container, and treats it as something to avoid overlapping.
function findForeignPopupNear(selectionRect: DOMRect): DOMRect | null {
  const sel = window.getSelection();
  const anchorNode = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).commonAncestorContainer : null;
  const cx = selectionRect.left + selectionRect.width / 2;
  const probeY = Math.max(0, selectionRect.top - 12);
  const points: Array<[number, number]> = [
    [cx, probeY],
    [Math.max(0, cx - 40), probeY],
    [cx + 40, probeY],
  ];
  for (const [x, y] of points) {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el === document.documentElement || el === document.body) continue;
      if (el.closest("#smudge-host")) continue; // never treat our own UI as "foreign"
      if (anchorNode && el.contains(anchorNode)) continue; // the selected text's own container(s)
      const style = getComputedStyle(el);
      if (style.position !== "fixed" && style.position !== "absolute") continue;
      if (Number.isNaN(parseInt(style.zIndex, 10))) continue;
      const rect = el.getBoundingClientRect();
      // Roughly toolbar/button-sized — wide enough to skip huge page
      // sections that happen to be position:fixed (sticky headers, etc.)
      // while still catching an actual floating popup/toolbar.
      if (rect.width < 16 || rect.width > 480 || rect.height < 16 || rect.height > 160) continue;
      return rect;
    }
  }
  return null;
}

export class HighlightMode {
  private popupEl: HTMLElement | null = null;
  private active = false;

  constructor(private onHighlight: (selector: TextQuoteSelector, color: string) => void) {
    document.addEventListener("mouseup", () => this.handleMouseUp());
    document.addEventListener("mousedown", (e) => this.handleGlobalMouseDown(e));
  }

  toggle(): void {
    this.setActive(!this.active);
  }

  /** Used by the drawing palette's own Highlight tool (see whiteboard-overlay.ts), which
   * needs to set an exact state rather than blindly toggle relative to the side toolbar's. */
  setActive(active: boolean): void {
    this.active = active;
    if (!this.active) this.hidePopup();
  }

  isActive(): boolean {
    return this.active;
  }

  private handleGlobalMouseDown(e: MouseEvent): void {
    if (this.popupEl && !this.popupEl.contains(e.target as Node)) this.hidePopup();
  }

  private handleMouseUp(): void {
    if (!this.active) return;
    // Don't compete with the Quote flow's own selection listener while a
    // citation pick is in progress.
    if (isCitePicking()) return;
    // Deferred longer than a single tick: besides window.getSelection()
    // needing at least one tick to reflect the selection that just
    // finished, some sites show their own floating UI on the same
    // selection (see findForeignPopupNear) — waiting a little longer gives
    // that a chance to actually render before we decide where ours goes.
    setTimeout(() => {
      const selector = encodeCurrentSelection();
      if (!selector || !selector.exact.trim()) {
        this.hidePopup();
        return;
      }
      this.showPopup(selector);
    }, 80);
  }

  private showPopup(selector: TextQuoteSelector): void {
    this.hidePopup();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const popup = document.createElement("div");
    popup.className = "sd-highlight-popup";

    let top = Math.max(4, rect.top - 42);
    // If the host page put its own floating UI right where we'd otherwise
    // land, stack ours above that instead of overlapping it.
    const foreign = findForeignPopupNear(rect);
    if (foreign && foreign.top < rect.top && foreign.bottom > top) {
      top = Math.max(4, foreign.top - 42);
    }
    popup.style.left = `${rect.left + rect.width / 2}px`;
    popup.style.top = `${top}px`;
    popup.addEventListener("mousedown", (e) => e.stopPropagation());

    for (const color of HIGHLIGHT_COLORS) {
      const swatch = document.createElement("div");
      swatch.className = "sd-color-swatch";
      swatch.style.background = color;
      attachTooltip(swatch, "Highlight with this color");
      swatch.addEventListener("click", () => {
        this.onHighlight(selector, color);
        this.hidePopup();
        window.getSelection()?.removeAllRanges();
      });
      popup.appendChild(swatch);
    }

    getShadowRoot().appendChild(popup);
    this.popupEl = popup;
  }

  private hidePopup(): void {
    this.popupEl?.remove();
    this.popupEl = null;
  }
}
