// Cite-pick flow shared by sticky notes and the whiteboard text tool: shows
// a banner and waits for the user to either select text (preferred — it
// self-corrects if the page changes) or click/drag to mark a plain
// page-space spot (the fallback for pages with no selectable text, like a
// PDF opened in Chrome's built-in viewer or a bare image).

import { getShadowRoot } from "../shadow-root";
import { encodeCurrentSelection } from "./text-quote-selector";
import { getPagePos } from "../drawing/coords";
import { makeCiteRefFromText, makeCiteRefFromPosition } from "./cite";
import type { CiteRef } from "../../shared/types";

let picking = false;
let banner: HTMLElement | null = null;

const DRAG_THRESHOLD_PX = 6;
const DEFAULT_MARK_SIZE = { w: 48, h: 28 }; // used for a plain click, not a drag

export function isCitePicking(): boolean {
  return picking;
}

export function startCitePick(): Promise<CiteRef | null> {
  if (picking) return Promise.resolve(null);
  picking = true;

  const root = getShadowRoot();
  banner = document.createElement("div");
  banner.className = "sd-cite-banner";
  banner.textContent = "Select text to quote it, or click/drag to mark a spot — press Esc to cancel";
  root.appendChild(banner);

  return new Promise((resolve) => {
    let downClientX = 0;
    let downClientY = 0;
    let downPageX = 0;
    let downPageY = 0;

    const cleanup = () => {
      picking = false;
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("mouseup", onMouseUp, true);
      document.removeEventListener("keydown", onKeyDown, true);
      banner?.remove();
      banner = null;
    };

    const onMouseDown = (e: MouseEvent) => {
      downClientX = e.clientX;
      downClientY = e.clientY;
      [downPageX, downPageY] = getPagePos(e);
    };

    const onMouseUp = (e: MouseEvent) => {
      // Let the browser finish updating window.getSelection() first — a
      // couple of extra milliseconds (vs. the bare minimum 0ms tick)
      // matters more on a PDF text layer, which is made of far more and
      // far smaller positioned <span> elements than an ordinary paragraph.
      setTimeout(() => {
        const selector = encodeCurrentSelection();
        if (selector && selector.exact.trim()) {
          cleanup();
          resolve(makeCiteRefFromText(selector));
          return;
        }

        const dragged =
          Math.abs(e.clientX - downClientX) > DRAG_THRESHOLD_PX || Math.abs(e.clientY - downClientY) > DRAG_THRESHOLD_PX;
        const [upPageX, upPageY] = getPagePos(e);
        const rect = dragged
          ? {
              x: Math.min(downPageX, upPageX),
              y: Math.min(downPageY, upPageY),
              w: Math.abs(upPageX - downPageX),
              h: Math.abs(upPageY - downPageY),
            }
          : {
              x: downPageX - DEFAULT_MARK_SIZE.w / 2,
              y: downPageY - DEFAULT_MARK_SIZE.h / 2,
              w: DEFAULT_MARK_SIZE.w,
              h: DEFAULT_MARK_SIZE.h,
            };
        cleanup();
        resolve(makeCiteRefFromPosition(rect));
      }, 20);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cleanup();
        resolve(null);
      }
    };

    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("mouseup", onMouseUp, true);
    document.addEventListener("keydown", onKeyDown, true);
  });
}
