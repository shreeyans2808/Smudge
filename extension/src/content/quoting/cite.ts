// Cite token format: [CITE:<kind>:<base64(json selector)>:<snippet>]
// kind "t" = text-quote (re-anchored via TextQuoteSelector); kind "pos" =
// a raw page-space rectangle, the fallback for pages with no selectable
// text (PDFs, images) — see the CiteRef doc comment in shared/types.ts.

import type { CiteRef, PositionSelector, TextQuoteSelector } from "../../shared/types";

export const CITE_RE = /\[CITE:(t|pos):([A-Za-z0-9+/=]+):([^\]]+)\]/g;

function toBase64(json: string): string {
  return btoa(unescape(encodeURIComponent(json)));
}

function fromBase64(b64: string): string {
  return decodeURIComponent(escape(atob(b64)));
}

export function makeCiteToken(ref: CiteRef): string {
  const encoded = toBase64(JSON.stringify(ref.selector));
  return `[CITE:${ref.kind}:${encoded}:${ref.snippet}]`;
}

export function makeCiteRefFromText(selector: TextQuoteSelector): CiteRef {
  return { kind: "t", selector, snippet: selector.exact.slice(0, 80) };
}

export function makeCiteRefFromPosition(selector: PositionSelector): CiteRef {
  return { kind: "pos", selector, snippet: "Marked spot on the page" };
}

export function parseNoteContent(text: string): { plain: string; cites: CiteRef[] } {
  const cites: CiteRef[] = [];
  CITE_RE.lastIndex = 0;
  const plain = text
    .replace(CITE_RE, (_match, kind: string, encoded: string, snippet: string) => {
      try {
        const selector = JSON.parse(fromBase64(encoded));
        if (kind === "t") cites.push({ kind: "t", selector, snippet });
        else if (kind === "pos") cites.push({ kind: "pos", selector, snippet });
      } catch {
        // malformed token — drop silently
      }
      return "";
    })
    .replace(/\n+$/, "");
  return { plain, cites };
}

export function stripCiteTokens(text: string): string {
  CITE_RE.lastIndex = 0;
  return text.replace(CITE_RE, "").replace(/\n+$/, "");
}

export function joinTextAndCites(plain: string, cites: CiteRef[]): string {
  return plain + (cites.length ? "\n" + cites.map(makeCiteToken).join("") : "");
}
