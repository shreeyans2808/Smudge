import { getShadowRoot } from "../shadow-root";
import { renderPostItCard } from "./postit-card";
import { startCitePick } from "../quoting/cite-pick";
import { joinTextAndCites, parseNoteContent } from "../quoting/cite";
import { POSTIT_COLORS } from "../../shared/types";
import type { PostItNote } from "../../shared/types";

export class PostItManager {
  private notes: PostItNote[] = [];
  private layer: HTMLElement;
  private onChange: (notes: PostItNote[]) => void;

  constructor(onChange: (notes: PostItNote[]) => void) {
    this.onChange = onChange;
    const root = getShadowRoot();
    this.layer = document.createElement("div");
    this.layer.id = "sd-notes-layer";
    root.appendChild(this.layer);
  }

  loadInitial(notes: PostItNote[]): void {
    this.notes = notes;
    this.render();
  }

  private maxZ(): number {
    return this.notes.reduce((m, n) => Math.max(m, n.zIndex), 0);
  }

  addNote(): void {
    const note: PostItNote = {
      id: crypto.randomUUID(),
      x: window.scrollX + window.innerWidth - 260,
      y: window.scrollY + 60,
      text: "",
      color: POSTIT_COLORS[Math.floor(Math.random() * POSTIT_COLORS.length)]!,
      rotation: Math.random() * 6 - 3,
      zIndex: this.maxZ() + 1,
      minimized: false,
    };
    this.notes.push(note);
    this.commit();
  }

  private updateNote(id: string, patch: Partial<PostItNote>): void {
    const idx = this.notes.findIndex((n) => n.id === id);
    if (idx === -1) return;
    this.notes[idx] = { ...this.notes[idx]!, ...patch };
    this.commit();
  }

  // Used for keystrokes: a full render() rebuilds every card's DOM,
  // including the <textarea> being typed into, which drops focus after
  // every character. The textarea's own value is already correct (the
  // browser just updated it) — we only need to persist the change, not
  // re-render.
  private updateNoteSilently(id: string, patch: Partial<PostItNote>): void {
    const idx = this.notes.findIndex((n) => n.id === id);
    if (idx === -1) return;
    this.notes[idx] = { ...this.notes[idx]!, ...patch };
    this.onChange(this.notes);
  }

  private deleteNote(id: string): void {
    this.notes = this.notes.filter((n) => n.id !== id);
    this.commit();
  }

  // Deliberately does NOT go through updateNote()/render(): this runs
  // synchronously at the start of a drag gesture (see postit-card.ts),
  // before startDrag() attaches its listeners. A full render() there would
  // tear down and rebuild every card's DOM mid-gesture, leaving the drag's
  // onMove callback pointing at a now-detached element — the note would
  // stop visibly following the cursor the moment its z-index needed to
  // change (i.e. as soon as more than one note exists and you drag a note
  // that isn't already on top). Mutating the live element directly avoids
  // rebuilding anything out from under the in-progress drag.
  private bringToFront(id: string): void {
    const note = this.notes.find((n) => n.id === id);
    if (!note || note.zIndex === this.maxZ()) return;
    note.zIndex = this.maxZ() + 1;
    const el = this.layer.querySelector<HTMLElement>(`[data-note-id="${id}"]`);
    if (el) el.style.zIndex = String(note.zIndex);
    this.onChange(this.notes);
  }

  private async startCitePickFor(id: string): Promise<void> {
    const ref = await startCitePick();
    if (!ref) return;
    const note = this.notes.find((n) => n.id === id);
    if (!note) return;
    const { plain, cites } = parseNoteContent(note.text);
    this.updateNote(id, { text: joinTextAndCites(plain, [...cites, ref]) });
  }

  private commit(): void {
    this.render();
    this.onChange(this.notes);
  }

  private render(): void {
    // Not innerHTML = "": sites with a Trusted Types CSP (GitHub, many
    // Google properties, etc.) throw on any innerHTML assignment, which
    // would abort this render synchronously and take the whole content
    // script down with it since this runs during initial load.
    while (this.layer.firstChild) this.layer.removeChild(this.layer.firstChild);
    for (const note of this.notes) {
      const el = renderPostItCard(note, {
        onDragEnd: (id, x, y) => this.updateNote(id, { x, y }),
        onBringToFront: (id) => this.bringToFront(id),
        onTextInput: (id, text) => this.updateNoteSilently(id, { text }),
        onTextChange: (id, text) => this.updateNote(id, { text }),
        onDelete: (id) => this.deleteNote(id),
        onSetMinimized: (id, minimized) => this.updateNote(id, { minimized }),
        onStartCitePick: (id) => void this.startCitePickFor(id),
      });
      this.layer.appendChild(el);
    }
  }
}
