// The floating on-page toolbar that appears at the side of the viewport when
// the extension icon is clicked for the current tab — replacing the old
// popup dropdown's "Sticky note" / "Draw" buttons, which required opening
// the dropdown and clicking blind at a button you couldn't see relative to
// the page. This toggles per tab (in-memory only: a fresh page load starts
// hidden again) and mounts inside the shared shadow root like every other
// piece of on-page UI here.

import { getShadowRoot } from "./shadow-root";
import { createIcon } from "./ui/icons";

export type SideToolbarCallbacks = {
  onNote: () => void;
  onDraw: () => void;
  onToggleHighlight: () => void;
};

function iconButton(iconName: Parameters<typeof createIcon>[0], title: string): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.className = "sd-side-btn";
  btn.title = title;
  btn.appendChild(createIcon(iconName, 18));
  const label = document.createElement("span");
  label.className = "sd-side-label";
  label.textContent = title;
  btn.appendChild(label);
  return btn;
}

export class SideToolbar {
  private el: HTMLElement;
  private visible = false;

  constructor(cb: SideToolbarCallbacks) {
    this.el = document.createElement("div");
    this.el.className = "sd-side-toolbar";
    // Stops clicks/mousedowns on the toolbar from also being seen by the
    // host page's own document-level listeners — on some sites (YouTube's
    // player shortcuts among them) those can otherwise intercept or react
    // to interactions with our UI as if they were clicks on the page itself.
    this.el.addEventListener("mousedown", (e) => e.stopPropagation());
    this.el.addEventListener("click", (e) => e.stopPropagation());

    const noteBtn = iconButton("note", "Sticky note");
    noteBtn.addEventListener("click", () => cb.onNote());
    this.el.appendChild(noteBtn);

    const drawBtn = iconButton("draw", "Draw");
    drawBtn.addEventListener("click", () => cb.onDraw());
    this.el.appendChild(drawBtn);

    const highlightBtn = iconButton("highlighter", "Highlight");
    highlightBtn.addEventListener("click", () => {
      highlightBtn.classList.toggle("sd-side-btn-active");
      cb.onToggleHighlight();
    });
    this.el.appendChild(highlightBtn);

    getShadowRoot().appendChild(this.el);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.el.classList.toggle("sd-visible", this.visible);
  }
}
