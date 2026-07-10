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
import { HIGHLIGHT_COLORS } from "../../shared/types";
import type { TextQuoteSelector } from "../../shared/types";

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
    // Defer so window.getSelection() reflects the selection that just finished.
    setTimeout(() => {
      const selector = encodeCurrentSelection();
      if (!selector || !selector.exact.trim()) {
        this.hidePopup();
        return;
      }
      this.showPopup(selector);
    }, 0);
  }

  private showPopup(selector: TextQuoteSelector): void {
    this.hidePopup();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const popup = document.createElement("div");
    popup.className = "sd-highlight-popup";
    popup.style.left = `${rect.left + rect.width / 2}px`;
    popup.style.top = `${Math.max(4, rect.top - 42)}px`;
    popup.addEventListener("mousedown", (e) => e.stopPropagation());

    for (const color of HIGHLIGHT_COLORS) {
      const swatch = document.createElement("div");
      swatch.className = "sd-color-swatch";
      swatch.style.background = color;
      swatch.title = "Highlight with this color";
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
