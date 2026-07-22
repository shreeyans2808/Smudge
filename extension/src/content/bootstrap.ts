// Shared setup for sticky notes, drawing, and highlighting — used by both
// the regular content script (content/index.ts) and our custom PDF viewer
// page (pdf-viewer/viewer.ts, which calls this once it has finished
// rendering the PDF's pages and text layers into the DOM). Both are just
// "a page with a body" as far as this code is concerned.

import { mountShadowRoot } from "./shadow-root";
import { getPageKey } from "./page-key";
import { PostItManager } from "./sticky-notes/sticky-notes";
import { WhiteboardOverlay } from "./drawing/whiteboard-overlay";
import { HighlightManager } from "./highlighting/highlight-manager";
import { HighlightMode } from "./highlighting/highlight-mode";
import { SideToolbar } from "./side-toolbar";
import { getAuthState, onAuthStateChange } from "./auth/auth-client";
import { showSessionExpiredBanner, hideSessionExpiredBanner } from "./ui/session-banner";
import {
  fetchNotes,
  saveNotes,
  fetchWhiteboard,
  saveWhiteboard,
  fetchHighlights,
  saveHighlights,
} from "./persistence/api-client";
import { SaveQueue } from "./persistence/save-queue";
import type { RuntimeMessage, PostItNote, WBData, Highlight } from "../shared/types";

type PendingAction = "TOGGLE_SIDE_TOOLBAR";

let dispatch: ((action: PendingAction) => void) | null = null;
const pendingActions: PendingAction[] = [];

function handleAction(action: PendingAction): void {
  if (dispatch) dispatch(action);
  else pendingActions.push(action); // bootstrap hasn't finished setting up yet — replay once it has
}

// Registered synchronously at module load — cheap (just a listener), so
// this runs on every regular page whether or not the extension is ever
// used there. The actual heavy setup (bootstrapStickyDraw's fetches, DOM
// mounting, keydown listeners, etc.) does NOT run until the first message
// arrives, i.e. the user has actually clicked the extension icon for this
// tab — see runBootstrapOnce() below. Nothing runs on a page just from
// visiting it.
chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
  if (message.type === "TOGGLE_SIDE_TOOLBAR") {
    handleAction(message.type);
    runBootstrapOnce();
  }
});

// Memoized so it's safe to call from multiple places (a TOGGLE_SIDE_TOOLBAR
// message AND the PDF viewer's own direct call, in either order) without
// mounting everything twice.
let bootstrapPromise: Promise<void> | null = null;

function runBootstrapOnce(autoShowToolbar = false): Promise<void> {
  if (!bootstrapPromise) bootstrapPromise = runBootstrap(autoShowToolbar);
  return bootstrapPromise;
}

/**
 * Entry point for pages that should set up immediately rather than waiting
 * for the extension icon to be clicked — currently just the PDF viewer,
 * since navigating there is already an explicit "I want to annotate this"
 * action. `autoShowToolbar` additionally opens the side toolbar right away
 * instead of leaving it hidden until toggled.
 */
export function bootstrapStickyDraw(options?: { autoShowToolbar?: boolean }): Promise<void> {
  return runBootstrapOnce(options?.autoShowToolbar ?? false);
}

async function runBootstrap(autoShowToolbar: boolean): Promise<void> {
  const css = await fetch(chrome.runtime.getURL("styles/shadow.css")).then((r) => r.text());
  mountShadowRoot(css);

  // The toolbar mounts and starts responding to clicks immediately — before
  // any of the network-bound setup below. postIts/whiteboard aren't ready
  // yet at this point (they need the fetches below to know what to load),
  // so a click that arrives in that window is queued and replayed the
  // moment they exist, the same way TOGGLE_SIDE_TOOLBAR messages are queued
  // above. Without this, opening the toolbar itself would silently wait on
  // that same fetch — and on a cold-starting backend (a scaled-to-zero Fly
  // machine can take a few seconds to wake up) that made it look like the toolbar
  // just didn't work at all on a fresh page, since there was nothing to
  // suggest anything was still loading.
  let postIts: PostItManager | null = null;
  let whiteboard: WhiteboardOverlay | null = null;
  let highlightMode: HighlightMode | null = null;
  const pendingClicks: Array<"note" | "draw"> = [];

  const sideToolbar = new SideToolbar({
    onNote: () => (postIts ? postIts.addNote() : pendingClicks.push("note")),
    onDraw: () => (whiteboard ? whiteboard.toggle() : pendingClicks.push("draw")),
  });
  // The PDF viewer is a dedicated annotation page (navigating there is
  // already the explicit "I want to annotate this" action), so the toolbar
  // shouldn't require a second, redundant click on the extension icon.
  if (autoShowToolbar) sideToolbar.toggle();

  dispatch = (action) => {
    if (action === "TOGGLE_SIDE_TOOLBAR") sideToolbar.toggle();
  };
  while (pendingActions.length > 0) dispatch(pendingActions.shift()!);

  const pageKey = await getPageKey();
  const auth = await getAuthState();

  const [initialNotes, initialShapes, initialHighlights] = await Promise.all([
    auth ? fetchNotes(pageKey) : Promise.resolve<PostItNote[]>([]),
    auth ? fetchWhiteboard(pageKey) : Promise.resolve<WBData>([]),
    auth ? fetchHighlights(pageKey) : Promise.resolve<Highlight[]>([]),
  ]);

  const notesQueue = new SaveQueue<PostItNote[]>("notes", pageKey, (notes) => saveNotes(pageKey, notes), 800, () => {});
  postIts = new PostItManager((notes) => notesQueue.schedule(notes));
  postIts.loadInitial(initialNotes);

  // autoFlush: false — drawing is the single heaviest per-frame rendering
  // cost on the page (especially on a long PDF), so a background save
  // shouldn't be competing with that mid-gesture. Nothing is sent until the
  // palette's Save button is clicked (see palette.ts / whiteboard-overlay.ts).
  const wbQueue = new SaveQueue<WBData>(
    "whiteboard",
    pageKey,
    (shapes) => saveWhiteboard(pageKey, shapes),
    1500,
    (state) => whiteboard?.setSaveState(state === "offline" ? "dirty" : state),
    false,
  );
  whiteboard = new WhiteboardOverlay(
    initialShapes,
    (shapes) => wbQueue.schedule(shapes),
    () => wbQueue.flushNow(),
    // highlightMode isn't constructed until just below — safe regardless,
    // since this callback can only actually fire once the palette exists
    // and the user picks its Highlight tool, well after bootstrap finishes.
    (active) => highlightMode?.setActive(active),
  );

  const highlightsQueue = new SaveQueue<Highlight[]>(
    "highlights",
    pageKey,
    (highlights) => saveHighlights(pageKey, highlights),
    500,
    () => {},
  );
  const highlights = new HighlightManager((data) => highlightsQueue.schedule(data));
  highlights.loadInitial(initialHighlights);
  highlightMode = new HighlightMode((selector, color) => highlights.add(selector, color));

  for (const click of pendingClicks) {
    if (click === "note") postIts.addNote();
    else whiteboard.toggle();
  }

  onAuthStateChange((state) => {
    if (!state) {
      // Signed out mid-session (explicitly, or because the background
      // service worker detected an expired/invalid session token on a save
      // and cleared it — see service-worker.ts) — keep working locally, just
      // stop persisting, and say so instead of failing silently.
      showSessionExpiredBanner(() => {
        chrome.runtime.sendMessage({ type: "AUTH_SIGN_IN" });
      });
      return;
    }
    hideSessionExpiredBanner();
  });

  const wb = whiteboard;
  document.addEventListener("keydown", (e) => {
    if (!wb.isActive()) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") {
      wb.toggle();
    } else if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      wb.undo();
    } else if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
      e.preventDefault();
      wb.redo();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      wb.deleteSelected();
    }
  });
}
