// Translucent "cover" blocks: drag out a box in any colour, and it fades
// away after the chosen duration (or stays until draw mode is closed).
// Ephemeral like the laser — never persisted. Fixed to the viewport.

import { getShadowRoot } from "../shadow-root";

const COVER_ALPHA = 0.45;
const FADE_MS = 400;

function toTranslucent(color: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${COVER_ALPHA})`;
}

export class CoverManager {
  private covers = new Set<HTMLElement>();
  private draft: { el: HTMLElement; x: number; y: number } | null = null;

  begin(x: number, y: number, color: string): void {
    const el = document.createElement("div");
    el.className = "sd-cover";
    el.style.background = toTranslucent(color);
    getShadowRoot().appendChild(el);
    this.draft = { el, x, y };
    this.update(x, y);
  }

  update(x: number, y: number): void {
    const d = this.draft;
    if (!d) return;
    d.el.style.left = `${Math.min(d.x, x)}px`;
    d.el.style.top = `${Math.min(d.y, y)}px`;
    d.el.style.width = `${Math.abs(x - d.x)}px`;
    d.el.style.height = `${Math.abs(y - d.y)}px`;
  }

  /** durationMs of 0 means "until draw mode is closed". */
  end(durationMs: number): void {
    const d = this.draft;
    if (!d) return;
    this.draft = null;
    if (d.el.offsetWidth < 3 || d.el.offsetHeight < 3) {
      d.el.remove();
      return;
    }
    this.covers.add(d.el);
    if (durationMs > 0) window.setTimeout(() => this.remove(d.el), durationMs);
  }

  private remove(el: HTMLElement): void {
    if (!this.covers.delete(el)) return;
    el.classList.add("sd-cover-fading");
    window.setTimeout(() => el.remove(), FADE_MS);
  }

  clearAll(): void {
    this.draft?.el.remove();
    this.draft = null;
    for (const el of this.covers) el.remove();
    this.covers.clear();
  }
}
