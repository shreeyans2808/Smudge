// Importing this registers its onMessage listener (cheap), so the icon click works.
// actually triggers bootstrapStickyDraw() lazily on the first click of the
// extension icon — see bootstrap.ts. Nothing here calls it directly for a
// regular page load; only the PDF viewer (pdf-viewer/viewer.ts) does that
// eagerly, since navigating there is already an explicit action.
import { bootstrapStickyDraw } from "./bootstrap";
import { PDF_AUTO_OPEN_KEY, PDF_BYPASS_HASH } from "../shared/types";
import type { RuntimeMessage } from "../shared/types";

// PDFs stay on Chrome's own viewer by default: sticky notes and drawing
// should work there as a plain overlay (quoting/highlighting can't, since
// Chrome never exposes a PDF's text to any extension — see pdf-viewer/ for
// the opt-in enhanced viewer that fixes that). The options page and the
// popup's "Open enhanced PDF viewer" button are still there for anyone who
// wants the enhanced viewer instead.
//
// document.contentType (not just a ".pdf" URL suffix) is what actually
// detects a PDF reliably — plenty of PDFs, arXiv's /pdf/<id> URLs among
// them, don't have ".pdf" anywhere in the URL at all.
function isPdfDocument(): boolean {
  return document.contentType === "application/pdf" || /\.pdf(?:$|[?#])/i.test(location.href);
}

// Answered even when we don't redirect, so the popup can offer an
// "Open enhanced viewer" button when it's actually relevant.
chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message.type === "IS_PDF_PAGE") {
    sendResponse({ ok: true, isPdf: isPdfDocument() });
    return true;
  }
  return undefined;
});

// The only thing this needs to do eagerly: redirect into the enhanced PDF
// viewer when auto-open is on. Everything else (sticky notes, drawing,
// highlighting) stays completely dormant on a regular page — including a
// native-viewer PDF page — until the user clicks the extension icon and
// bootstrap.ts's message listener kicks off the real setup.
async function main(): Promise<void> {
  // The enhanced viewer's "back to original page" link navigates here with
  // this hash specifically so we DON'T immediately redirect right back into
  // it — without this check, auto-open (the default) would turn "back to
  // original" into an infinite bounce between the two viewers.
  const bypassing = location.hash === PDF_BYPASS_HASH;
  if (bypassing) {
    history.replaceState(null, "", location.pathname + location.search);
  }

  if (isPdfDocument() && !bypassing) {
    const { [PDF_AUTO_OPEN_KEY]: autoOpen } = await chrome.storage.local.get(PDF_AUTO_OPEN_KEY);
    if (autoOpen === true) {
      const viewerUrl = `${chrome.runtime.getURL("pdf-viewer/viewer.html")}?file=${encodeURIComponent(location.href)}`;
      location.replace(viewerUrl);
    }
    // Auto-open is opt-in and off by default: fall through and stay dormant,
    // same as any other page, on Chrome's native PDF viewer instead.
  }

  // Restore saved notes/drawings/highlights on load for signed-in users.
  // Previously nothing rendered until the extension icon was clicked, so
  // after a reload or a discarded/restored tab everything looked gone.
  if (!(isPdfDocument() && !bypassing && location.protocol !== "file:")) {
    const { authState } = await chrome.storage.local.get("authState");
    if (authState) void bootstrapStickyDraw();
  }
}

void main();
