// Debounced autosave with an offline-safe retry buffer. If a save fails
// (network error, backend down, a scaled-to-zero Fly machine waking up), the pending
// payload is written to chrome.storage.local as a crash-safety buffer only —
// Postgres remains the authoritative store; this buffer is cleared the
// moment a retry succeeds. In-progress edits are never silently dropped.

export type SaveState = "saved" | "saving" | "dirty" | "offline";

// A page loaded before an extension reload/update keeps running its old
// content script, but chrome.* calls from it start throwing "Extension
// context invalidated." Detecting this lets a stale tab stop retrying
// forever instead of spamming errors every 30s until the tab is refreshed.
function isExtensionContextValid(): boolean {
  try {
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
}

export class SaveQueue<T> {
  private timer: number | undefined;
  private retryInterval: number | undefined;
  private latest: T | null = null;
  private pending = false;
  private storageKey: string;

  constructor(
    kind: string,
    pageKey: string,
    userId: string,
    private saveFn: (data: T) => Promise<boolean>,
    private debounceMs: number,
    private onStateChange: (state: SaveState) => void,
    // When false, schedule() only records the latest data and marks it
    // dirty — it never starts the debounce timer, so nothing is sent over
    // the network until flushNow() is called explicitly (a Save button).
    // Used for the whiteboard specifically: on a long PDF, drawing is
    // already the single biggest per-frame rendering cost on the page (see
    // whiteboard-overlay.ts), and a background save firing mid-gesture has
    // no business competing with that, however small it is in practice.
    private autoFlush: boolean = true,
  ) {
    // Keyed by user too: a buffer left by account A must never be flushed
    // into account B's data if someone else signs in on this machine.
    this.storageKey = `sd-queue-${kind}-${userId}-${pageKey}`;
    void this.flushPersistedQueue();
    window.addEventListener("online", () => void this.flushPersistedQueue());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void this.flushPersistedQueue();
      // Switching tabs: don't sit on a debounce timer (browsers throttle
      // timers in background tabs) — send what's pending right now.
      else if (this.pending) this.flushNow();
    });
    // Reload/close/navigate away within the debounce window.
    window.addEventListener("pagehide", () => {
      if (this.pending) this.flushNow();
    });
    this.retryInterval = window.setInterval(() => void this.flushPersistedQueue(), 30_000);
  }

  schedule(data: T): void {
    this.latest = data;
    this.pending = true;
    this.onStateChange("dirty");
    if (!this.autoFlush) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), this.debounceMs);
  }

  /** Saves whatever is currently pending right away, bypassing the debounce timer. */
  flushNow(): void {
    window.clearTimeout(this.timer);
    void this.flush();
  }

  private async flush(): Promise<void> {
    if (this.latest === null) return;
    if (!isExtensionContextValid()) {
      this.destroy();
      return;
    }
    const data = this.latest;
    this.pending = false;
    this.onStateChange("saving");
    const ok = await this.trySave(data);
    try {
      if (ok) {
        this.onStateChange("saved");
        await chrome.storage.local.remove(this.storageKey);
      } else {
        this.onStateChange("offline");
        await chrome.storage.local.set({ [this.storageKey]: data });
      }
    } catch {
      this.destroy();
    }
  }

  private async trySave(data: T): Promise<boolean> {
    try {
      return await this.saveFn(data);
    } catch {
      return false;
    }
  }

  private async flushPersistedQueue(): Promise<void> {
    if (!isExtensionContextValid()) {
      this.destroy();
      return;
    }
    try {
      const stored = await chrome.storage.local.get(this.storageKey);
      const pending = stored[this.storageKey] as T | undefined;
      if (pending === undefined) return;
      const ok = await this.trySave(pending);
      if (ok) {
        await chrome.storage.local.remove(this.storageKey);
        this.onStateChange("saved");
      }
    } catch {
      this.destroy();
    }
  }

  destroy(): void {
    window.clearTimeout(this.timer);
    window.clearInterval(this.retryInterval);
  }
}
