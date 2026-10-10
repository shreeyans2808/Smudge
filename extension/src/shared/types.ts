// Shared types used across content scripts, background, popup, and options.

// "t" (text-quote) anchors to real selectable text, re-found via
// TextQuoteSelector on revisit — works on any ordinary page.
// "pos" (position) anchors to a raw page-space rectangle instead. It's the
// fallback for pages with no selectable text to point at, like a PDF opened
// in Chrome's built-in viewer (the rendered text isn't exposed to the page's
// DOM at all) or a bare image. Less robust than "t" — if the underlying
// page's layout shifts between visits, the marked spot can drift — but it's
// the only option when there's no text to anchor to.
export type CiteRef =
  | { kind: "t"; selector: TextQuoteSelector; snippet: string }
  | { kind: "pos"; selector: PositionSelector; snippet: string };

export type TextQuoteSelector = {
  exact: string;
  prefix: string;
  suffix: string;
};

export type PositionSelector = {
  x: number;
  y: number;
  w: number;
  h: number;
};

// Which separately-scrollable page region an item belongs to, so it scrolls
// with that region (see content/scroll-container.ts). undefined = legacy
// (the page's primary scroll area), "w" = the window itself.
export type Anchor = string | undefined;

export type PostItNote = {
  id: string;
  anchor?: string;
  x: number;
  y: number;
  text: string; // plain text + embedded [CITE:t:...] tokens
  color: string;
  rotation: number;
  zIndex: number;
  minimized: boolean;
};

export type PenShape = {
  id: string;
  anchor?: string;
  t: "pen" | "eraser";
  pts: [number, number][];
  color: string;
  sz: number;
};

export type LineShape = {
  id: string;
  anchor?: string;
  t: "line" | "arrow" | "rect" | "ellipse";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  sz: number;
};

export type TextShape = {
  id: string;
  anchor?: string;
  t: "text";
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
};

export type ImageShape = {
  id: string;
  anchor?: string;
  t: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  src: string; // JPEG data URL, scaled down and compressed at insert time
};

export type WBShape = PenShape | LineShape | TextShape | ImageShape;
export type WBData = WBShape[];

export const MAX_IMAGE_SIDE = 800; // px, longest side after downscaling

export type Highlight = {
  id: string;
  selector: TextQuoteSelector;
  color: string;
};

export const POSTIT_COLORS = ["#fef9f3", "#fbecd4", "#f5e0c0", "#ead4ad", "#e8cba8"];
export const COLORS = ["#192025", "#1f6f7b", "#e05252", "#27ae60", "#f39c12", "#8e44ad", "#2980b9", "#ffffff"];
export const SIZES = [2, 4, 8, 14];
// rgba with alpha, not solid hex: the highlight overlay lives in its own
// isolated stacking context (needed to force it above the page via a max
// z-index), so mix-blend-mode has nothing to blend with there — real alpha
// transparency is what actually makes the marker look translucent.
export const HIGHLIGHT_COLORS = [
  "rgba(255, 241, 118, 0.5)",
  "rgba(165, 214, 167, 0.5)",
  "rgba(144, 202, 249, 0.5)",
  "rgba(244, 143, 177, 0.5)",
  "rgba(255, 204, 128, 0.5)",
];

export type AuthState = {
  token: string;
  userId: string;
  email: string;
} | null;

export type RuntimeMessage =
  | { type: "AUTH_SIGN_IN" }
  | { type: "AUTH_SIGN_OUT" }
  | { type: "AUTH_GET_STATE" }
  | { type: "TOGGLE_SIDE_TOOLBAR" }
  | { type: "DELETE_MY_DATA" }
  | { type: "IS_PDF_PAGE" }
  | { type: "API_REQUEST"; method: "GET" | "PUT"; path: string; body?: unknown };

export type ApiResponse = { ok: boolean; status: number; data: unknown };

// chrome.storage.local key: whether PDFs auto-redirect into Smudge's
// enhanced PDF.js viewer (default) or stay on Chrome's native viewer until
// the user explicitly opens the enhanced one from the popup.
export const PDF_AUTO_OPEN_KEY = "pdfAutoOpen";

// URL hash used by the enhanced viewer's "back to original page" link: a
// one-time signal telling content/index.ts not to immediately auto-redirect
// this specific navigation straight back into the viewer it just came from.
export const PDF_BYPASS_HASH = "#sd-no-redirect";
