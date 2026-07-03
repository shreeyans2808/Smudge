import { PDF_AUTO_OPEN_KEY } from "../shared/types";
import type { RuntimeMessage } from "../shared/types";

const deleteBtn = document.getElementById("delete-data") as HTMLButtonElement;
const statusEl = document.getElementById("delete-status")!;
const pdfAutoOpenCheckbox = document.getElementById("pdf-auto-open") as HTMLInputElement;

deleteBtn.addEventListener("click", async () => {
  if (!confirm("This permanently deletes your account and every saved note/drawing. Continue?")) return;
  deleteBtn.disabled = true;
  statusEl.textContent = "Deleting…";
  const res = await chrome.runtime.sendMessage({ type: "DELETE_MY_DATA" } satisfies RuntimeMessage);
  statusEl.textContent = res.ok ? "Your data has been deleted." : `Failed: ${res.error}`;
  deleteBtn.disabled = false;
});

async function initPdfAutoOpen(): Promise<void> {
  const { [PDF_AUTO_OPEN_KEY]: autoOpen } = await chrome.storage.local.get(PDF_AUTO_OPEN_KEY);
  pdfAutoOpenCheckbox.checked = autoOpen === true; // off by default
}

pdfAutoOpenCheckbox.addEventListener("change", () => {
  void chrome.storage.local.set({ [PDF_AUTO_OPEN_KEY]: pdfAutoOpenCheckbox.checked });
});

void initPdfAutoOpen();
