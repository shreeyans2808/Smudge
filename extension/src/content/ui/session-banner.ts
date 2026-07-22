// Shown when the background service worker detects that our session token
// is no longer valid (see service-worker.ts's apiRequest 401 handling) and
// clears it — without this, a save just silently stops working with nothing
// on the page to explain why.

import { getShadowRoot } from "../shadow-root";

let bannerEl: HTMLElement | null = null;

export function showSessionExpiredBanner(onSignIn: () => void): void {
  if (bannerEl) return; // already showing
  const el = document.createElement("div");
  el.className = "sd-session-banner";

  const text = document.createElement("span");
  text.textContent = "Signed out — new changes aren't being saved.";
  el.appendChild(text);

  const signInBtn = document.createElement("button");
  signInBtn.className = "sd-session-banner-btn";
  signInBtn.textContent = "Sign in";
  signInBtn.addEventListener("click", () => {
    onSignIn();
    hideSessionExpiredBanner();
  });
  el.appendChild(signInBtn);

  const dismiss = document.createElement("button");
  dismiss.className = "sd-session-banner-dismiss";
  dismiss.textContent = "✕";
  dismiss.addEventListener("click", () => hideSessionExpiredBanner());
  el.appendChild(dismiss);

  el.addEventListener("mousedown", (e) => e.stopPropagation());
  el.addEventListener("click", (e) => e.stopPropagation());

  getShadowRoot().appendChild(el);
  bannerEl = el;
}

export function hideSessionExpiredBanner(): void {
  bannerEl?.remove();
  bannerEl = null;
}
