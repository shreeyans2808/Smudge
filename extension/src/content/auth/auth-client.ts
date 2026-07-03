// Content scripts can't call chrome.identity directly, but they can read the
// session state the background service worker already wrote to
// chrome.storage.local, and react live to sign-in/out via storage events.

import type { AuthState } from "../../shared/types";

export async function getAuthState(): Promise<AuthState> {
  try {
    const { authState } = await chrome.storage.local.get("authState");
    return authState ?? null;
  } catch {
    // Stale tab whose content script predates the last extension reload —
    // chrome.storage is no longer reachable from this context.
    return null;
  }
}

export function onAuthStateChange(cb: (state: AuthState) => void): () => void {
  const listener = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
    if (area !== "local" || !("authState" in changes)) return;
    cb((changes.authState.newValue as AuthState) ?? null);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
