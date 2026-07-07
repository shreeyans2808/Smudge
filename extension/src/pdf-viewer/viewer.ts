// Renders a PDF as real HTML (canvas per page + a genuine selectable text
// layer) using pdf.js, then boots the same sticky-note/drawing/highlight
// code used on regular pages. This exists because Chrome's built-in PDF
// viewer seals the PDF's text inside an opaque internal object that no
// extension can read — see content/index.ts for the redirect that lands
// PDF tabs here instead.

import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { bootstrapStickyDraw } from "../content/bootstrap";
import { PDF_BYPASS_HASH } from "../shared/types";

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("pdf-viewer/pdf.worker.min.mjs");

const statusEl = document.getElementById("pdf-status")!;
const pagesEl = document.getElementById("pdf-pages")!;
const backLink = document.getElementById("pdf-back-link") as HTMLAnchorElement;
const toolbarTitle = document.getElementById("pdf-toolbar-title")!;

function targetWidth(): number {
  return Math.min(900, window.innerWidth - 32);
}

async function renderPage(pdf: PDFDocumentProxy, pageNum: number): Promise<void> {
  const page = await pdf.getPage(pageNum);
  const unscaled = page.getViewport({ scale: 1 });
  const scale = targetWidth() / unscaled.width;
  const viewport = page.getViewport({ scale });

  const pageDiv = document.createElement("div");
  pageDiv.className = "pdf-page";
  pageDiv.style.width = `${viewport.width}px`;
  pageDiv.style.height = `${viewport.height}px`;
  // pdf.js's TextLayer sizes and positions its own container and every span
  // using CSS calc()/round() expressions that read these custom properties
  // — without them defined anywhere, the expressions are invalid, so the
  // text layer's container silently falls back to auto-sizing and every
  // span renders at the browser's default font-size instead of its real
  // one. That mismatch between the (wrongly-sized) invisible text and the
  // canvas glyphs underneath it is what makes selection look glitchy/seamed.
  pageDiv.style.setProperty("--total-scale-factor", String(scale));
  pageDiv.style.setProperty("--scale-round-x", "1px");
  pageDiv.style.setProperty("--scale-round-y", "1px");

  // Render at the display's actual pixel density, not just the CSS size —
  // without this the canvas bitmap is only as sharp as a 1x display, which
  // looks visibly blurry (and makes the text harder to precisely select)
  // on any standard Retina/high-DPI screen. The canvas's CSS size stays at
  // the viewport's logical size; only its internal bitmap resolution and
  // the render transform scale up to match devicePixelRatio.
  const outputScale = window.devicePixelRatio || 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width * outputScale);
  canvas.height = Math.floor(viewport.height * outputScale);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  pageDiv.appendChild(canvas);

  const ctx = canvas.getContext("2d")!;
  const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
  await page.render({ canvasContext: ctx, viewport, canvas, transform }).promise;

  // Width/height are NOT set here: pdf.js's TextLayer constructor sizes this
  // container itself via setLayerDimensions(), which needs the CSS
  // variables set above on pageDiv (an ancestor, so they inherit down) to
  // resolve correctly.
  const textLayerDiv = document.createElement("div");
  textLayerDiv.className = "textLayer";
  pageDiv.appendChild(textLayerDiv);

  const textLayer = new pdfjsLib.TextLayer({
    textContentSource: page.streamTextContent(),
    container: textLayerDiv,
    viewport,
  });
  await textLayer.render();

  pagesEl.appendChild(pageDiv);
}

// Text spans in the text layer are absolutely positioned with real gaps
// between them (margins, inter-line spacing, column gutters) — unlike normal
// flowing HTML text, those gaps have no underlying text node at all. When a
// drag-selection's cursor crosses one of those gaps, the browser has to guess
// which nearby text to extend the selection to, and that guess is what was
// still causing a visible glitch/jump even after the sizing fix above (which
// only fixed the *rendering*, not this drag-extension behavior). Freezing the
// selection while the cursor is over a gap — by preventing the mousemove's
// default action, which Chrome consults before extending the Range — keeps
// the last good selection state until the cursor is back over real text.
function initSelectionStabilizer(): void {
  let dragging = false;

  document.addEventListener("mousedown", (e) => {
    dragging = !!(e.target as HTMLElement).closest?.(".textLayer");
  });
  document.addEventListener("mouseup", () => {
    dragging = false;
  });
  document.addEventListener(
    "mousemove",
    (e) => {
      if (!dragging) return;
      const overSpan = (e.target as HTMLElement).tagName === "SPAN" && (e.target as HTMLElement).closest(".textLayer");
      if (!overSpan) e.preventDefault();
    },
    { capture: true },
  );
}

function filenameFromUrl(url: string): string {
  try {
    const path = new URL(url).pathname;
    const last = path.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : "Document";
  } catch {
    return "Document";
  }
}

// PDFs often carry a real title in their own metadata (the /Info dictionary)
// — arXiv papers among them — which reads a lot better than a URL-derived
// filename like "2503.19878". Falls back to the filename if the PDF has no
// title of its own.
async function displayTitleFor(pdf: PDFDocumentProxy, fileUrl: string): Promise<string> {
  try {
    const { info } = await pdf.getMetadata();
    const title = (info as { Title?: unknown }).Title;
    if (typeof title === "string" && title.trim()) return title.trim();
  } catch {
    // metadata read failed — fall through to the filename
  }
  return filenameFromUrl(fileUrl);
}

async function main(): Promise<void> {
  const fileUrl = new URLSearchParams(location.search).get("file");
  if (!fileUrl) {
    statusEl.textContent = "No PDF file specified.";
    return;
  }

  // We got here via location.replace(), so the original PDF URL isn't in
  // this tab's back/forward history — without this link there'd be no way
  // back to Chrome's normal viewer short of retyping the URL. The bypass
  // hash stops content/index.ts's auto-open (on by default) from redirecting
  // this navigation straight back into this same viewer.
  backLink.addEventListener("click", (e) => {
    e.preventDefault();
    const target = new URL(fileUrl);
    target.hash = PDF_BYPASS_HASH.slice(1); // URL.hash setter adds its own leading "#"
    location.href = target.toString();
  });
  toolbarTitle.textContent = filenameFromUrl(fileUrl);

  try {
    const pdf = await pdfjsLib.getDocument({ url: fileUrl, withCredentials: true }).promise;
    const displayTitle = await displayTitleFor(pdf, fileUrl);
    document.title = `${displayTitle} — Smudge`;
    toolbarTitle.textContent = displayTitle;

    for (let i = 1; i <= pdf.numPages; i++) {
      statusEl.textContent = `Rendering page ${i} of ${pdf.numPages}…`;
      await renderPage(pdf, i);
    }
    statusEl.classList.add("hidden");
  } catch (err) {
    statusEl.textContent = `Failed to load PDF: ${err instanceof Error ? err.message : String(err)}`;
    return;
  }

  initSelectionStabilizer();
  // Unlike a regular page (dormant until the extension icon is clicked —
  // see content/index.ts), landing on this viewer is already the explicit
  // "I want to annotate this PDF" action, so both the setup and the side
  // toolbar itself happen immediately instead of waiting for a second click.
  void bootstrapStickyDraw({ autoShowToolbar: true });
}

void main();
