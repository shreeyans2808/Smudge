// Ported from whiteboard.tsx's undo/redo stack: an array of full-snapshot
// WBData states plus a cursor. Only committed shapes go on the stack.

import type { WBData, WBShape } from "../../shared/types";

// Without a cap, a long drawing session accumulates one full snapshot array
// per commit for the entire page lifetime — unbounded growth for no benefit,
// since nobody is going to undo 500 steps back. Oldest history is dropped
// once the cap is exceeded (undo just stops going back further, same as
// most editors).
const MAX_HISTORY = 150;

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
    if (stack.length > MAX_HISTORY) stack = stack.slice(stack.length - MAX_HISTORY);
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
}
