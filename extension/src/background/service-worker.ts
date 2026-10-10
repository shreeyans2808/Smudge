// Background service worker: owns the Google sign-in flow (chrome.identity is
// only available in extension pages, not content scripts) and exposes auth
// state to the popup/options/content scripts via chrome.storage + messages.

import type { ApiResponse, AuthState, RuntimeMessage } from "../shared/types";

declare const process: { env: { STICKY_DRAW_API_BASE: string } };
const API_BASE = process.env.STICKY_DRAW_API_BASE;

// "Chrome Extension" type OAuth clients only work through
// chrome.identity.getAuthToken() (matched to this extension's ID by Google,
// no redirect URI involved) — not launchWebAuthFlow. getAuthToken returns an
// opaque access token, not a JWT id_token, so the backend verifies it via
// Google's tokeninfo endpoint instead of decoding it locally.
let cachedToken: string | null = null;

async function getGoogleAccessToken(interactive: boolean): Promise<string> {
  const result = await chrome.identity.getAuthToken({ interactive });
  const token = typeof result === "string" ? result : result?.token;
  if (!token) throw new Error("Google did not return an access token.");
  cachedToken = token;
  return token;
}

async function signIn(interactive = true): Promise<AuthState> {
  const accessToken = await getGoogleAccessToken(interactive);

  const res = await fetch(`${API_BASE}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accessToken }),
  });
  if (!res.ok) throw new Error(`Backend auth failed (${res.status}).`);
  const data = (await res.json()) as { token: string; userId: string; email: string };

  const state: AuthState = { token: data.token, userId: data.userId, email: data.email };
  await chrome.storage.local.set({ authState: state });
  return state;
}

async function signOut(): Promise<void> {
  if (cachedToken) {
    await chrome.identity.removeCachedAuthToken({ token: cachedToken });
    cachedToken = null;
  }
  await chrome.storage.local.remove("authState");
}

async function getAuthState(): Promise<AuthState> {
  const { authState } = await chrome.storage.local.get("authState");
  return authState ?? null;
}

// Content scripts share the host page's origin for fetch() (e.g.
// https://en.wikipedia.org), not chrome-extension://<id> — so a
// content-script fetch straight to our API would always be rejected by the
// server's origin-locked CORS policy. Proxying data requests through the
// background service worker (which does have a real chrome-extension://
// origin, same as the auth flow above) is what actually lets this work.
async function apiRequest(method: "GET" | "PUT", path: string, body?: unknown): Promise<ApiResponse> {
  const state = await getAuthState();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (state) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // no/invalid JSON body — leave data as null
  }
  // A 401 here means the stored session token is no longer valid (expired,
  // or signed by a rotated JWT_SECRET) — every save was silently failing
  // while the popup still showed "signed in" from stale cached state. Clear
  // it so that's no longer a lie: the popup goes back to "not signed in" and
  // content scripts (via onAuthStateChange, see auth-client.ts) find out
  // right away instead of only on next page load.
  if (res.status === 401 && state) {
    await chrome.storage.local.remove("authState");
  }
  return { ok: res.ok, status: res.status, data };
}

async function deleteMyData(): Promise<void> {
  const state = await getAuthState();
  if (!state) return;
  await fetch(`${API_BASE}/api/account`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${state.token}` },
  });
  // The server deletes the whole user record, which invalidates the session
  // token. Deleting your data shouldn't sign you out, so quietly re-create
  // the session from the Google token Chrome already has cached (no popup).
  // Only fall back to signed-out if that isn't possible.
  try {
    await signIn(false);
  } catch {
    await signOut();
  }
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case "AUTH_SIGN_IN":
          sendResponse({ ok: true, state: await signIn() });
          break;
        case "AUTH_SIGN_OUT":
          await signOut();
          sendResponse({ ok: true });
          break;
        case "AUTH_GET_STATE":
          sendResponse({ ok: true, state: await getAuthState() });
          break;
        case "DELETE_MY_DATA":
          await deleteMyData();
          sendResponse({ ok: true });
          break;
        case "API_REQUEST":
          sendResponse(await apiRequest(message.method, message.path, message.body));
          break;
        default:
          sendResponse({ ok: false, error: "Unknown message type" });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  })();
  return true; // keep the message channel open for the async response
});
