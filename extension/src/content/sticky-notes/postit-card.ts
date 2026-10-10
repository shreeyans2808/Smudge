import { parseNoteContent, joinTextAndCites } from "../quoting/cite";
import { flashCite } from "../quoting/flash";
import { startDrag } from "../drag";
import { createIcon } from "../ui/icons";
import { contentPosToDocument } from "../scroll-container";
import { attachTooltip } from "../ui/tooltip";
import type { PostItNote } from "../../shared/types";

export type PostItCallbacks = {
  onDragEnd: (id: string, x: number, y: number) => void;
  onBringToFront: (id: string) => void;
  /** Keystroke updates: persists without rebuilding the card's DOM (would drop textarea focus). */
  onTextInput: (id: string, text: string) => void;
  /** Cite added/removed: persists and re-renders (the cite chip list needs to update). */
  onTextChange: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onSetMinimized: (id: string, minimized: boolean) => void;
  onStartCitePick: (id: string) => void;
};

const CARD_WIDTH = 220;

function minimizedPreview(plain: string, citeCount: number): string {
  const trimmed = plain.trim();
  if (trimmed) return trimmed.slice(0, 22);
  if (citeCount > 0) return `${citeCount} cite${citeCount === 1 ? "" : "s"}`;
  return "Note";
}

export function renderPostItCard(note: PostItNote, cb: PostItCallbacks): HTMLElement {
  const { plain, cites } = parseNoteContent(note.text);

  if (note.minimized) {
    const pill = document.createElement("div");
    pill.className = "postit-minimized-btn";
    pill.dataset.noteId = note.id;
    const [pillLeft, pillTop] = contentPosToDocument(note.x, note.y, note.anchor);
    pill.style.left = `${pillLeft}px`;
    pill.style.top = `${pillTop}px`;
    pill.style.background = note.color;
    pill.style.zIndex = String(note.zIndex);
    const pinIcon = createIcon("note", 12);
    pinIcon.style.marginRight = "4px";
    pinIcon.style.verticalAlign = "-2px";
    pill.appendChild(pinIcon);
    pill.appendChild(document.createTextNode(minimizedPreview(plain, cites.length)));
    pill.addEventListener("mousedown", (e) => {
      cb.onBringToFront(note.id);
      startDrag(e, {
        originX: note.x,
        originY: note.y,
        anchor: note.anchor,
        onMove: (dx, dy) => {
          const [left, top] = contentPosToDocument(note.x + dx, note.y + dy, note.anchor);
          pill.style.left = `${left}px`;
          pill.style.top = `${top}px`;
        },
        onEnd: (x, y) => cb.onDragEnd(note.id, x, y),
        onClickInstead: () => cb.onSetMinimized(note.id, false),
      });
    });
    return pill;
  }

  const card = document.createElement("div");
  card.className = "postit-card";
  card.dataset.noteId = note.id;
  const [cardLeft, cardTop] = contentPosToDocument(note.x, note.y, note.anchor);
  card.style.left = `${cardLeft}px`;
  card.style.top = `${cardTop}px`;
  card.style.width = `${CARD_WIDTH}px`;
  card.style.background = note.color;
  card.style.zIndex = String(note.zIndex);
  card.style.transform = `rotate(${note.rotation}deg)`;
  card.addEventListener("mousedown", () => cb.onBringToFront(note.id));

  const header = document.createElement("div");
  header.className = "postit-header";
  // The whole header bar is the drag handle (not just the narrow gap between
  // buttons) — a title-bar-style drag target is what people actually expect
  // to be able to grab. Clicks that land on one of the header's own buttons
  // are left alone so those still work normally.
  header.addEventListener("mousedown", (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.stopPropagation();
    cb.onBringToFront(note.id);
    startDrag(e, {
      originX: note.x,
      originY: note.y,
      anchor: note.anchor,
      clampW: CARD_WIDTH,
      onMove: (dx, dy) => {
        const [left, top] = contentPosToDocument(note.x + dx, note.y + dy, note.anchor);
        card.style.left = `${left}px`;
        card.style.top = `${top}px`;
      },
      onEnd: (x, y) => cb.onDragEnd(note.id, x, y),
    });
  });

  const quoteBtn = document.createElement("button");
  quoteBtn.className = "sd-icon-btn";
  quoteBtn.appendChild(createIcon("quote", 13));
  attachTooltip(quoteBtn, "Add a quote from this page");
  quoteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    cb.onStartCitePick(note.id);
  });
  header.appendChild(quoteBtn);

  const spacer = document.createElement("div");
  spacer.className = "spacer";
  header.appendChild(spacer);

  const minBtn = document.createElement("button");
  minBtn.className = "sd-icon-btn";
  minBtn.appendChild(createIcon("minimize", 13));
  attachTooltip(minBtn, "Minimize");
  minBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    cb.onSetMinimized(note.id, true);
  });
  header.appendChild(minBtn);

  const delBtn = document.createElement("button");
  delBtn.className = "sd-icon-btn";
  delBtn.appendChild(createIcon("close", 13));
  attachTooltip(delBtn, "Delete");
  delBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    cb.onDelete(note.id);
  });
  header.appendChild(delBtn);

  card.appendChild(header);

  const textarea = document.createElement("textarea");
  textarea.value = plain;
  textarea.rows = 5;
  textarea.addEventListener("mousedown", (e) => e.stopPropagation());
  // A click is actually two separate events (mousedown, then click), each
  // with its own independent propagation — stopping mousedown alone (above)
  // doesn't stop click from also bubbling out separately. That gap mattered:
  // sites with a "keep focus on my own input" pattern (ChatGPT and Claude's
  // chat box among them) commonly listen for click on document to refocus
  // themselves — since that wasn't blocked, clicking into this textarea
  // would focus it for an instant and then immediately lose focus back to
  // the page's own input, so anything typed landed there instead. That in
  // turn explains the YouTube spacebar case too: once focus is stolen away,
  // the keydown-stopPropagation below never runs, because keystrokes aren't
  // targeting this textarea anymore.
  textarea.addEventListener("click", (e) => e.stopPropagation());
  // Keyboard events bubble out through the shadow boundary by default —
  // without this, sites with their own global keyboard shortcuts (YouTube's
  // spacebar-to-play/pause is the classic case) still see every keystroke
  // typed in here, and since they call preventDefault() on it, the
  // spacebar (or whatever key they intercept) never actually reaches the
  // textarea at all.
  textarea.addEventListener("keydown", (e) => e.stopPropagation());
  textarea.addEventListener("keyup", (e) => e.stopPropagation());
  textarea.addEventListener("keypress", (e) => e.stopPropagation());
  textarea.addEventListener("input", () => {
    cb.onTextInput(note.id, joinTextAndCites(textarea.value, cites));
  });
  card.appendChild(textarea);

  if (cites.length > 0) {
    const citeList = document.createElement("div");
    citeList.className = "postit-cites";
    for (const ref of cites) {
      const chip = document.createElement("div");
      chip.className = "cite-card";
      const snippet = document.createElement("span");
      snippet.className = "snippet";
      snippet.textContent = ref.snippet;
      chip.appendChild(snippet);

      const remove = document.createElement("span");
      remove.className = "remove";
      remove.appendChild(createIcon("close", 10));
      remove.addEventListener("click", (e) => {
        e.stopPropagation();
        const remaining = cites.filter((c) => c !== ref);
        cb.onTextChange(note.id, joinTextAndCites(textarea.value, remaining));
      });
      chip.appendChild(remove);

      chip.addEventListener("click", () => flashCite(ref));
      citeList.appendChild(chip);
    }
    card.appendChild(citeList);
  }

  const fold = document.createElement("div");
  fold.className = "postit-fold";
  card.appendChild(fold);

  return card;
}
