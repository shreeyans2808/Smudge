// Mounts a single shadow-DOM root for all injected UI, isolating our CSS from
// the host page (and vice versa) regardless of the site's own stylesheets.

let shadowRootSingleton: ShadowRoot | null = null;

export function mountShadowRoot(css: string): ShadowRoot {
  if (shadowRootSingleton) return shadowRootSingleton;

  const host = document.createElement("div");
  host.id = "smudge-host";
  // Fixed at (0,0) with no size of its own; children position themselves
  // in page-space (scrollX/scrollY-aware) or viewport-space as needed.
  host.style.cssText = "all: initial; position: absolute; top: 0; left: 0; z-index: 2147483647;";
  document.documentElement.appendChild(host);

  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  root.appendChild(style);

  shadowRootSingleton = root;
  return root;
}

export function getShadowRoot(): ShadowRoot {
  if (!shadowRootSingleton) throw new Error("Shadow root not mounted yet");
  return shadowRootSingleton;
}
