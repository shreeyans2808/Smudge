import { getAuthState } from "../auth/auth-client";
import type { ApiResponse, Highlight, PostItNote, RuntimeMessage, WBData } from "../../shared/types";

// Requests are proxied through the background service worker instead of
// calling fetch() here directly — a content script's fetch() carries the
// host page's origin (e.g. https://en.wikipedia.org), which the server's
// origin-locked CORS policy correctly rejects. The background page has a
// real chrome-extension:// origin, same as the sign-in flow.
async function apiRequest(method: "GET" | "PUT", path: string, body?: unknown): Promise<ApiResponse> {
  return chrome.runtime.sendMessage({ type: "API_REQUEST", method, path, body } satisfies RuntimeMessage);
}

// null = the request itself failed (server unreachable, not signed in) —
// distinct from an empty list, which means "this page has nothing saved".
// Callers must treat null as "unknown, don't overwrite" rather than "empty".
export async function fetchNotes(pageKey: string): Promise<PostItNote[] | null> {
  const auth = await getAuthState();
  if (!auth) return null;
  const res = await apiRequest("GET", `/api/notes?pageKey=${encodeURIComponent(pageKey)}`);
  if (!res.ok) return null;
  return (res.data as { notes: PostItNote[] }).notes ?? [];
}

export async function saveNotes(pageKey: string, notes: PostItNote[]): Promise<boolean> {
  const auth = await getAuthState();
  if (!auth) return false;
  const res = await apiRequest("PUT", "/api/notes", { pageKey, notes });
  return res.ok;
}

export async function fetchWhiteboard(pageKey: string): Promise<WBData | null> {
  const auth = await getAuthState();
  if (!auth) return null;
  const res = await apiRequest("GET", `/api/whiteboard?pageKey=${encodeURIComponent(pageKey)}`);
  if (!res.ok) return null;
  return (res.data as { shapes: WBData }).shapes ?? [];
}

export async function saveWhiteboard(pageKey: string, shapes: WBData): Promise<boolean> {
  const auth = await getAuthState();
  if (!auth) return false;
  const res = await apiRequest("PUT", "/api/whiteboard", { pageKey, shapes });
  return res.ok;
}

export async function fetchHighlights(pageKey: string): Promise<Highlight[] | null> {
  const auth = await getAuthState();
  if (!auth) return null;
  const res = await apiRequest("GET", `/api/highlights?pageKey=${encodeURIComponent(pageKey)}`);
  if (!res.ok) return null;
  return (res.data as { highlights: Highlight[] }).highlights ?? [];
}

export async function saveHighlights(pageKey: string, highlights: Highlight[]): Promise<boolean> {
  const auth = await getAuthState();
  if (!auth) return false;
  const res = await apiRequest("PUT", "/api/highlights", { pageKey, highlights });
  return res.ok;
}
