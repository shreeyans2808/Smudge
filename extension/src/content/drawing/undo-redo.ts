// Ported from whiteboard.tsx's undo/redo stack: an array of full-snapshot
// WBData states plus a cursor. Only committed shapes go on the stack.

import type { WBData, WBShape } from "../../shared/types";

// Without a cap, a long drawing session accumulates one full snapshot array
// per commit for the entire page lifetime — unbounded growth for no benefit,
// since nobody is going to undo 500 steps back. Oldest history is dropped
// once the cap is exceeded (undo just stops going back further, same as
// most editors).
const MAX_HISTORY = 150;

// Each history entry is a full deep copy of every shape — including base64
// data-URL images, which can be megabytes each. 150 snapshots of an
// image-heavy drawing can pin hundreds of MB for the page's lifetime, so
// once the history contains image shapes the cap drops sharply (undo depth
// is a fair trade for not OOMing a long session).
const MAX_HISTORY_WITH_IMAGES = 20;

function historyCap(stack: WBData[]): number {
  return stack.some((snap) => snap.some((s) => s.t === "image"))
    ? MAX_HISTORY_WITH_IMAGES
    : MAX_HISTORY;
}

export class UndoRedoStack {
  private stack: WBData[] = [[]];
  private idx = 0;
  private onChange: (shapes: WBData) => void;

  constructor(initial: WBData, onChange: (shapes: WBData) => void) {
    this.stack = [initial];
    this.idx = 0;
    this.onChange = onChange;
  }

  get current(): WBData {
    return this.stack[this.idx]!;
  }

  /** Pushes an arbitrary new snapshot as a single undo step. */
  commit(next: WBData): void {
    let stack = this.stack.slice(0, this.idx + 1).concat([next]);
    const cap = historyCap(stack);
    if (stack.length > cap) stack = stack.slice(stack.length - cap);
    this.stack = stack;
    this.idx = this.stack.length - 1;
    this.onChange(next);
  }

  pushShape(shape: WBShape): void {
    this.commit([...this.current, shape]);
  }

  replaceShape(id: string, shape: WBShape): void {
    this.commit(this.current.map((s) => (s.id === id ? shape : s)));
  }

  /** Replaces several shapes at once as a single undo step — used by group-move. */
  replaceMany(updated: WBShape[]): void {
    const byId = new Map(updated.map((s) => [s.id, s]));
    this.commit(this.current.map((s) => byId.get(s.id) ?? s));
  }

  removeMany(ids: Set<string>): void {
    this.commit(this.current.filter((s) => !ids.has(s.id)));
  }

  undo(): void {
    if (this.idx <= 0) return;
    this.idx -= 1;
    this.onChange(this.current);
  }

  redo(): void {
    if (this.idx >= this.stack.length - 1) return;
    this.idx += 1;
    this.onChange(this.current);
  }

  clearAll(): void {
    this.commit([]);
  }

  /** Replace the whole history after a re-fetch (re-signed-in, re-synced with the server). */
  reset(shapes: WBData): void {
    this.stack = [shapes];
    this.idx = 0;
    this.onChange(shapes);
  }
}
