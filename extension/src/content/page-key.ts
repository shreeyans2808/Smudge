// Normalizes the current page's URL into a stable key so notes/drawings
// re-attach to the same page on future visits, ignoring tracking params
// and hash fragments (which never affect content identity).

// "ref" must match the exact param name, not a prefix — otherwise
// meaningful params like reference= or region= get stripped too.
const TRACKING_PARAM_PREFIXES = ["utm_", "fbclid", "gclid", "mc_", "igshid"];
const TRACKING_PARAM_NAMES = ["ref"];

function stripTrackingParams(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of [...params.keys()]) {
    const lower = key.toLowerCase();
    if (
      TRACKING_PARAM_PREFIXES.some((p) => lower.startsWith(p)) ||
      TRACKING_PARAM_NAMES.includes(lower)
    ) {
      params.delete(key);
    }
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

function canonicalUrl(): string {
  // Our own PDF viewer page (chrome-extension://.../pdf-viewer/viewer.html?file=<original url>)
  // must be keyed by the *original* PDF's URL, not its own location — otherwise
  // every PDF opened through it would collide on the same key.
  if (location.protocol === "chrome-extension:" && location.pathname.includes("/pdf-viewer/")) {
    const file = new URLSearchParams(location.search).get("file");
    if (file) {
      try {
        const original = new URL(file);
        return original.origin + original.pathname + stripTrackingParams(original.search);
      } catch {
        return file;
      }
    }
  }
  return location.origin + location.pathname + stripTrackingParams(location.search);
}

async function sha256Hex(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

let cachedKey: string | null = null;

export async function getPageKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  cachedKey = await sha256Hex(canonicalUrl());
  return cachedKey;
}

// SPA navigations (pushState/replaceState/popstate) change the URL without a
// page load, so the cached key would keep pointing at the page the tab first
// landed on — notes created after navigating would be saved under the wrong
// page. Exported so bootstrap can detect a navigation and re-sync.
export function invalidatePageKey(): void {
  cachedKey = null;
}
