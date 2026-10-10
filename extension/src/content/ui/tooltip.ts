// A small styled hover tooltip for icon-only buttons (tool buttons, color
// swatches, size buttons, note header icons) — the native title attribute
// technically already does this, but its browser-default delay and plain
// system styling make it easy to miss and inconsistent with everything
// else here. Sets aria-label too, so screen readers still get the name
// even though title itself is deliberately not used (avoids a redundant
// second tooltip appearing alongside this one).

import { getShadowRoot } from "../shadow-root";

let tooltipEl: HTMLElement | null = null;
let showTimer = 0;
let watchTimer = 0;

function show(target: HTMLElement, text: string): void {
  hide();
  const el = document.createElement("div");
  el.className = "sd-tooltip";
  el.textContent = text;
  getShadowRoot().appendChild(el);
  const rect = target.getBoundingClientRect();
  el.style.left = `${rect.left + rect.width / 2}px`;
  el.style.top = `${rect.top - 7}px`;
  tooltipEl = el;
  // The target can vanish (popup closed on click, palette closed) or the
  // pointer can leave without a mouseleave ever firing, which used to leave
  // the tooltip stranded on screen. Drop it as soon as the target is gone
  // or no longer hovered.
  watchTimer = window.setInterval(() => {
    if (!target.isConnected || !target.matches(":hover")) hide();
  }, 100);
}

function hide(): void {
  window.clearInterval(watchTimer);
  tooltipEl?.remove();
  tooltipEl = null;
}

export function attachTooltip(el: HTMLElement, text: string): void {
  el.setAttribute("aria-label", text);
  el.addEventListener("mouseenter", () => {
    window.clearTimeout(showTimer);
    showTimer = window.setTimeout(() => {
      if (el.isConnected) show(el, text);
    }, 300);
  });
  el.addEventListener("mouseleave", () => {
    window.clearTimeout(showTimer);
    hide();
  });
  el.addEventListener("mousedown", () => {
    window.clearTimeout(showTimer);
    hide();
  });
  el.addEventListener("click", () => {
    window.clearTimeout(showTimer);
    hide();
  });
}
