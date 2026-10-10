import { createIcon } from "../content/ui/icons";
import type { AuthState, RuntimeMessage } from "../shared/types";

const PIN_TIP_DISMISSED_KEY = "pinTipDismissed";

const statusEl = document.getElementById("status")!;
const signinBtn = document.getElementById("signin") as HTMLButtonElement;
const signoutBtn = document.getElementById("signout") as HTMLButtonElement;
const deleteBtn = document.getElementById("delete-data") as HTMLButtonElement;
const optionsLink = document.getElementById("options-link") as HTMLAnchorElement;
const actionsEl = document.getElementById("actions")!;
const pinTipEl = document.getElementById("pin-tip")!;
const pinTipDismissBtn = document.getElementById("pin-tip-dismiss") as HTMLButtonElement;
const openPdfViewerBtn = document.getElementById("open-pdf-viewer") as HTMLButtonElement;
const pdfNativeNoticeEl = document.getElementById("pdf-native-notice")!;

pinTipDismissBtn.appendChild(createIcon("close", 11));

// Set before render() runs, so it knows whether to hide the (non-functional)
// on-page action buttons instead of showing them and letting clicks
// silently do nothing.
let isNativePdfPage = false;

function sendToBackground<T = unknown>(message: RuntimeMessage): Promise<{ ok: boolean; state?: T; error?: string }> {
  return chrome.runtime.sendMessage(message);
}

// Deliberately doesn't close the popup — unlike the old note/draw buttons,
// which performed their action immediately and had nothing left to show,
// this just reveals the on-page toolbar, and closing the popup out from
// under someone reaching for the sign-in status right above it would be
// disorienting.
async function toggleSideToolbarOnActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_SIDE_TOOLBAR" } satisfies RuntimeMessage);
}

function render(state: AuthState): void {
  if (state) {
    statusEl.textContent = `Signed in as ${state.email}`;
    signinBtn.style.display = "none";
    signoutBtn.style.display = "block";
    deleteBtn.style.display = "block";
  } else {
    statusEl.textContent = "Not signed in — annotations won't be saved.";
    signinBtn.style.display = "block";
    signoutBtn.style.display = "none";
    deleteBtn.style.display = "none";
  }
  // The on-page actions work even when signed out (session-only, not
  // persisted) — only the sign-in-gated buttons above toggle visibility.
  // On Chrome's native PDF viewer none of them work at all (see
  // initPdfViewerButton), so they stay hidden there instead.
  actionsEl.style.display = isNativePdfPage ? "none" : "block";
}

async function refresh(): Promise<void> {
  const res = await sendToBackground<AuthState>({ type: "AUTH_GET_STATE" });
  render(res.state ?? null);
}

async function initPinTip(): Promise<void> {
  const { [PIN_TIP_DISMISSED_KEY]: dismissed } = await chrome.storage.local.get(PIN_TIP_DISMISSED_KEY);
  if (!dismissed) pinTipEl.style.display = "block";
}

pinTipDismissBtn.addEventListener("click", async () => {
  pinTipEl.style.display = "none";
  await chrome.storage.local.set({ [PIN_TIP_DISMISSED_KEY]: true });
});

signinBtn.addEventListener("click", async () => {
  statusEl.textContent = "Opening Google sign-in…";
  const res = await sendToBackground<AuthState>({ type: "AUTH_SIGN_IN" });
  if (res.ok) {
    render(res.state ?? null);
  } else {
    statusEl.textContent = `Sign-in failed: ${res.error}`;
  }
});

signoutBtn.addEventListener("click", async () => {
  await sendToBackground({ type: "AUTH_SIGN_OUT" });
  render(null);
});

deleteBtn.addEventListener("click", async () => {
  if (!confirm("Delete all your saved sticky notes and drawings across every page? This cannot be undone.")) return;
  await sendToBackground({ type: "DELETE_MY_DATA" });
  await refresh();
});

optionsLink.addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

// Chrome's PDF embed swallows all mouse input within its bounds regardless
// of our overlay's z-index (confirmed: notes/canvas mount with no errors,
// but never receive clicks) — so on a native-viewer PDF tab, the on-page
// actions are hidden and replaced with a notice pointing at the enhanced
// viewer instead, which is a real page we render and has none of these
// limitations.
async function initPdfViewerButton(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) return;

  const viewerPrefix = chrome.runtime.getURL("pdf-viewer/viewer.html");
  if (tab.url.startsWith(viewerPrefix)) return; // already viewing it here

  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: "IS_PDF_PAGE" } satisfies RuntimeMessage);
    if (!res?.isPdf) return;
    isNativePdfPage = true;
    pdfNativeNoticeEl.style.display = "block";
    actionsEl.style.display = "none";
    openPdfViewerBtn.style.display = "block";
    openPdfViewerBtn.addEventListener("click", () => {
      chrome.tabs.create({ url: `${viewerPrefix}?file=${encodeURIComponent(tab.url!)}` });
      window.close();
    });
  } catch {
    // No content script listening (restricted page, extension just reloaded, etc.) — skip silently.
  }
}

async function init(): Promise<void> {
  // PDF detection first, so render() (triggered by refresh()) already knows
  // whether to hide the on-page action buttons instead of flashing them
  // and then hiding them a moment later.
  await initPdfViewerButton();
  await refresh();
  await initPinTip();
  // Chrome's native PDF viewer swallows all page input (see
  // initPdfViewerButton) — the on-page toolbar would just sit there inert,
  // so only toggle it on pages where it can actually work.
  if (!isNativePdfPage) void toggleSideToolbarOnActiveTab();
}

void init();
