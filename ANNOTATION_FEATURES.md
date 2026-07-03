# Annotation & Drawing Features — Technical & Functional Reference

This document describes two intertwined annotation systems built into the blog post viewer: **Sticky Notes** (floating post-it cards) and the **Overlay Whiteboard / Drawing System**. Both support quoting directly from the article or embedded PDFs — "cites" that become clickable links back to the original source.

---

## Table of Contents

1. [Shared Concept: Cite References](#1-shared-concept-cite-references)
2. [Sticky Notes (Post-It Cards)](#2-sticky-notes-post-it-cards)
   - 2.1 [Functional Overview](#21-functional-overview)
   - 2.2 [Data Model & Persistence](#22-data-model--persistence)
   - 2.3 [Cite Pick Flow](#23-cite-pick-flow)
   - 2.4 [Cite Tokens in Note Text](#24-cite-tokens-in-note-text)
   - 2.5 [Clicking a Cite — Scroll & Flash](#25-clicking-a-cite--scroll--flash)
   - 2.6 [Dragging & Z-Order](#26-dragging--z-order)
   - 2.7 [Minimizing](#27-minimizing)
3. [Overlay Drawing / Whiteboard](#3-overlay-drawing--whiteboard)
   - 3.1 [Functional Overview](#31-functional-overview)
   - 3.2 [Architecture: Two-Canvas Design](#32-architecture-two-canvas-design)
   - 3.3 [Shape Data Model](#33-shape-data-model)
   - 3.4 [Drawing Tools](#34-drawing-tools)
     - Pen
     - Eraser
     - Line / Arrow
     - Rectangle / Ellipse
     - Text (with Cite)
     - Laser Pointer
   - 3.5 [Image Addition](#35-image-addition)
   - 3.6 [Undo / Redo / Clear](#36-undo--redo--clear)
   - 3.7 [Cite Tokens in Whiteboard Text](#37-cite-tokens-in-whiteboard-text)
   - 3.8 [Floating Tool Palette](#38-floating-tool-palette)
   - 3.9 [Side Canvas Panel](#39-side-canvas-panel)
   - 3.10 [Persistence & Save](#310-persistence--save)
   - 3.11 [BlogOverlayWhiteboard Wrapper](#311-blogoverlaywhiteboard-wrapper)
4. [PDF Viewer Annotations](#4-pdf-viewer-annotations)
   - 4.1 [PDF Cite Flash Highlight](#41-pdf-cite-flash-highlight)
   - 4.2 [PDF Sticky Notes](#42-pdf-sticky-notes)
5. [CSS & Animation Notes](#5-css--animation-notes)

---

## 1. Shared Concept: Cite References

A **cite reference** (`CiteRef`) is a pointer to a specific piece of content in the article. It can be:

| Kind | Points to | Token format |
|------|-----------|--------------|
| `"p"` | A paragraph (by index) | `[CITE:p:<paraIndex>:<snippet>]` |
| `"b"` | A non-paragraph block (image, video, file, PDF embed, etc.) by block ID | `[CITE:b:<blockId>:<snippet>]` |
| `"pdf"` | A region inside an embedded PDF, described by one or more highlight rectangles | `[CITE:pdf:<blockId>/<encodedRects>:<snippet>]` |

The `snippet` is up to 80 characters of human-readable text saved at pick time for display inside cite cards. Rects for PDF cites are encoded as `pageIndex~top~left~width~height` per rect, joined by `|` — all digits/dots/`~|`, safe inside token strings.

Both post-it notes and whiteboard text shapes store their cite references in-line as these tokens, making the entire annotation serializable to a plain string with no separate lookup table.

**Token parsing** is done by `parseCiteBody()` (for rendering into cite card UI) and `parseNoteContent()` (for splitting out the plain text portion vs. cite list for the post-it textarea). A single `CITE_RE` regex handles all three kinds.

---

## 2. Sticky Notes (Post-It Cards)

### 2.1 Functional Overview

Sticky notes are floating draggable cards rendered over the blog post. Each note has:

- **Free-text body** — a `<textarea>` for plain notes
- **Cite cards** — clickable quotes linking back to a paragraph, block, or PDF region
- **Color** — chosen from 5 warm cream/tan tones
- **Slight random rotation** (±3°) for a physical feel
- **Drag to reposition** — full-page absolute positioning, clamped to container width
- **Minimize** — collapses to a small pill that shows a preview of the note text; click to restore
- **Delete** — × button in the header
- **Bring-to-front** — clicking anywhere on a card bumps its `zIndex`

Notes are per-user, per-post, stored in `localStorage` — they are personal annotations, never synced to the server.

### 2.2 Data Model & Persistence

```ts
type PostItNote = {
  id: string;       // crypto.randomUUID()
  x: number;        // absolute left px within the scroll container
  y: number;        // absolute top px within the scroll container
  text: string;     // plain text + embedded cite tokens
  color: string;    // one of POSTIT_COLORS
  rotation: number; // degrees, assigned at creation, fixed thereafter
  zIndex: number;   // managed by bringToFront
  minimized: boolean;
};

const POSTIT_COLORS = ["#fef9f3","#fbecd4","#f5e0c0","#ead4ad","#e8cba8"];
```

**Storage key**: `vcd-postits-<userId>-<postId>` in `localStorage`.

Every mutation (create, move, text change, cite add/remove, minimize, delete) calls `savePostIts(notes)` immediately — there is no deferred flush. On mount, `loadPostIts()` reads from `localStorage` and hydrates `postIts` state.

New notes are created by `addPostIt()`:
- Positioned near the top-right of the visible viewport
- A random rotation in [-3, +3]° is assigned at creation and never changes
- `zIndex` is assigned as `max(existing zIndexes) + 1` at creation; subsequent `onBringToFront` calls update this dynamically

### 2.3 Cite Pick Flow

When the user clicks the **quote button** (↟) on a post-it header:

1. `handleAddCite()` calls `onStartCitePick()` — a prop passed down from the page
2. `startCitePick()` (in `PostDetailClient`) sets `citePicking = true` and returns a `Promise<CiteRef>` whose resolve function is stored in `citePickResolveRef`
3. The UI enters cite-pick mode: a top banner appears saying "Click a paragraph or block to cite it", the overlay canvas gets `pointerEvents: none` (so clicks pass through to article text), and the article cursor changes
4. The user clicks anywhere in the article body (`handleArticleMouseUp`)
   - If a paragraph element (`data-paragraph-index`) is in the click path: resolve with `{ kind: "p", index, snippet }`. Snippet is the current text selection if any, otherwise the first 80 chars of that paragraph
   - If a block element (`data-block-id`) is in the click path: resolve with `{ kind: "b", blockId, snippet }`
5. `citePicking` is set back to `false`, and the resolved `CiteRef` is returned to the caller
6. The caller appends the cite token to the note's raw text string

For **PDF cites**, the flow is handled separately: a PDF selection event fires (from the PDF highlight plugin) while `citePicking` is true, and resolves with `{ kind: "pdf", blockId, rects, snippet }`.

### 2.4 Cite Tokens in Note Text

The `note.text` field is a single string that may contain both plain prose and embedded cite tokens:

```
This is my note about the introduction.[CITE:p:0:The first paragraph begins…]
```

`parseNoteContent(text)` splits this into:
- `plain` — the human-readable text (tokens stripped out), shown in the `<textarea>`
- `cites` — an ordered array of `CiteRef` objects, shown as cards below the textarea

When the textarea value changes, the new `plain` text is joined back with all existing cite tokens:
```ts
onUpdate(e.target.value + (cites.length ? "\n" + cites.map(makeCiteToken).join("") : ""))
```

Removing a cite via its × button reconstructs the text string without that token.

### 2.5 Clicking a Cite — Scroll & Flash

`handleCiteClick(ref: CiteRef)` (in `PostDetailClient`) handles all three kinds:

**Paragraph cite (`kind: "p"`)**:
1. Find `[data-paragraph-index="${ref.index}"]` in the article DOM
2. `scrollIntoView({ behavior: "smooth", block: "start" })`
3. After 420 ms, call `flashTextInArticle(ref.index, ref.snippet)`:
   - Finds `<mark class="cite-pick-flash">` or similar elements wrapping the snippet text using a regex match
   - Adds a CSS animation class that fades from yellow → transparent over 2.8 s
   - After 2.8 s, unwraps the `<mark>` elements from the DOM

**Block cite (`kind: "b"`)**:
1. Find `[data-block-id="${ref.blockId}"]` in the article DOM
2. `scrollIntoView` to the block
3. After 420 ms, add CSS class `cite-flash` to the element (a border/glow animation), remove after 2.2 s

**PDF cite (`kind: "pdf"`)**:
1. Look up the `PdfViewer` ref via `pdfViewerRefs.current.get(ref.blockId)` (a `Map<blockId, RefObject<PdfViewerHandle>>`)
2. `scrollIntoView` the PDF block container on the page
3. After 350 ms (to let the page scroll settle), call `handle.current.flash(ref.rects)` on the PDF viewer's imperative handle

### 2.6 Dragging & Z-Order

`startDrag(e, clampW, clampH, onClickInstead?)` uses global `mousemove`/`mouseup` listeners:

- Movement < 4 px in either axis is treated as a click, not a drag — allows clicking the header to call `onClickInstead` (used for the minimized pill to expand the note)
- On drag end, position is clamped: `x` in `[0, containerW - clampW]`, `y` in `[0, ∞)`
- While dragging, the visual position is updated via local `drag` state (`{ dx, dy }`) so the note moves live without writing to `postIts` state every frame; only the final position is committed on `mouseup`

`onBringToFront` sets the note's `zIndex` to `max(all zIndexes) + 1`.

### 2.7 Minimizing

When minimized, `PostItCard` renders as a small `postit-minimized-btn` pill instead of the full card. The pill shows:
- A pencil/note icon
- A text preview: the first 22 chars of `plain`, or `"N cite(s)"` if there's no plain text, or just `"Note"` if empty

Clicking the pill calls `onSetMinimized(false)` via the `onClickInstead` path in `startDrag` (so drag still works on the pill without expanding it).

---

## 3. Overlay Drawing / Whiteboard

### 3.1 Functional Overview

Every blog post has an invisible overlay drawing layer that activates when the user presses a "Draw" / pencil button. Once active, the user can draw, annotate, and laser-point directly over the rendered blog post — everything scrolls with the content.

Tools available:
- **Pen** — freehand ink
- **Eraser** — erase ink/shapes from the canvas
- **Line** — straight line between two points
- **Arrow** — line with an arrowhead
- **Rectangle** — axis-aligned rect outline
- **Ellipse** — ellipse outline
- **Text** — click to place editable text (supports cite tokens)
- **Laser pointer** — ephemeral glowing trail that fades; never persisted
- **Add Image** — drag-and-drop or file-picker

Plus standard controls: color picker, size picker, undo, redo, clear, save.

### 3.2 Architecture: Two-Canvas Design

The overlay uses **two separate `<canvas>` elements**:

```
┌─────────────────────────────────────────────┐
│ Blog post scroll container (position:relative│
│  or positioned ancestor)                     │
│                                             │
│  ┌─────────────────────────────────────────┐│
│  │ shapesCanvas  (position: absolute)       ││  z-index: 5
│  │ — full scroll height, absolute top:0    ││  scrolls with content
│  │ — receives mouse events                 ││
│  └─────────────────────────────────────────┘│
│                                             │
└─────────────────────────────────────────────┘

┌─────────────────────────────────────────────┐
│ Viewport (fixed layer)                      │
│  ┌─────────────────────────────────────────┐│
│  │ laserCanvas   (position: fixed)          ││  z-index: 16
│  │ — sized to vBounds (visible area)       ││  only visible area
│  │ — pointer-events: none                  ││
│  └─────────────────────────────────────────┘│
└─────────────────────────────────────────────┘
```

**`shapesCanvas`** (absolute):
- Sized to `containerScrollHeight × containerScrollWidth` via a `ResizeObserver` on the scroll container — it always covers the full scrollable content
- All persistent shapes (pen strokes, shapes, text, images) are drawn here
- Receives `onMouseDown`, `onMouseMove`, `onMouseUp`, `onMouseLeave`, `onDrop`
- On `onWheel`, forwards scroll to `containerRef` so the page still scrolls while drawing

**`laserCanvas`** (fixed):
- Sized to `vBounds` (the visible rectangle of the scroll container, measured with `getBoundingClientRect`)
- Only receives laser pointer coordinates in **viewport space** (not page space), so the trail always renders in the visible area regardless of scroll position
- `pointer-events: none` — never intercepts mouse events
- Cleared and redrawn on every animation frame by the RAF loop

**Coordinate systems**:
- `getPagePos(e)` → `[x, y]` in page/canvas space: `e.clientX - rect.left` + scroll offset
- `getViewPos(e)` → `[vx, vy]` in viewport space: `e.clientX - vBounds.left`

### 3.3 Shape Data Model

```ts
type WBShape = PenShape | LineShape | TextShape | ImageShape;
export type WBData = WBShape[];
```

```ts
type PenShape = {
  id: string;
  t: "pen" | "eraser";
  pts: [number, number][];   // ordered list of page-space points
  color: string;             // hex color (eraser color ignored — uses destination-out)
  sz: number;                // stroke width in px
};

type LineShape = {
  id: string;
  t: "line" | "arrow" | "rect" | "ellipse";
  x1: number; y1: number;   // start/origin, page-space
  x2: number; y2: number;   // end/opposite corner, page-space
  color: string;
  sz: number;
};

type TextShape = {
  id: string;
  t: "text";
  x: number; y: number;     // top-left anchor, page-space
  text: string;             // raw text including cite tokens
  color: string;
  fontSize: number;         // px
};

type ImageShape = {
  id: string;
  t: "image";
  x: number; y: number;     // top-left, page-space
  w: number; h: number;     // dimensions in px
  src: string;              // data URL (JPEG, quality 0.85, max 800px side)
};
```

Constants:
- Canvas (standalone Whiteboard): `CW = 2200`, `CH = 2800` (fixed size)
- Overlay: sized dynamically to scroll container dimensions
- `COLORS = ["#192025","#1f6f7b","#e05252","#27ae60","#f39c12","#8e44ad","#2980b9","#ffffff"]`
- `SIZES = [2, 4, 8, 14]` px
- `FONT_SIZES = [12, 18, 28, 40]` (mapped from SIZES index for text tool)
- `MAX_IMG = 800` px — maximum side length for pasted/uploaded images (scaled down if larger)

### 3.4 Drawing Tools

#### Pen

- Activated by selecting the pen tool icon in the palette
- `onDown`: creates a new `PenShape` with `t: "pen"`, initial point = click position
- `onMove`: appends points to `live.current.pts`
- `onUp` / `onLeave`: calls `commitStroke()` which pushes the finished shape onto the undo stack

Rendering: canvas 2D `lineTo` through all accumulated points, `lineJoin: "round"`, `lineCap: "round"`.

#### Eraser

- Same flow as Pen but `t: "eraser"`
- When drawing overlay shapes: `drawOverlayShape` sets `ctx.globalCompositeOperation = "destination-out"` for eraser shapes, which punches transparent holes through the canvas instead of painting over with a color
- The standalone Whiteboard uses the same technique on its off-screen canvas during `commitStroke`

#### Line / Arrow

- `onDown`: records start point `(x1, y1)`
- `onMove`: updates `(x2, y2)` live — a preview is drawn on every frame
- `onUp`: commits the finished `LineShape`

Arrow rendering: after drawing the main line, two short lines are drawn at `(x2, y2)` at ±30° from the arrow direction, forming an arrowhead.

#### Rectangle / Ellipse

- Same as Line — two corner points define the bounding box
- Rect: `ctx.strokeRect`
- Ellipse: `ctx.ellipse` centered at the midpoint, radii = half the bounding box dimensions

#### Text

- `onDown` (text tool): if no active text input, records the click position and sets `textInput` state — this shows a `contentEditable` `<div>` rendered as a `position:fixed` overlay at the canvas coordinate mapped to viewport position
- The text box floats above everything at `z-index: 22`; a small "Quote" button appears just above it
- `onBlur` (when focus leaves the text box): calls `commitText()`, which creates or updates a `TextShape` with the typed content + any embedded cite tokens
- Pressing `Escape` cancels without committing
- Clicking an existing `TextShape` (hit-tested with `hitTextShape`) opens it for editing at the same position
- Font size is determined by the current size selector (maps SIZES → FONT_SIZES)

#### Laser Pointer

The laser is purely ephemeral — **never saved, never part of `WBData`**.

- `onMove` (with laser tool): pushes `{ x, y, t: Date.now() }` to `laserPts` (capped at 300 points); uses `getViewPos` (viewport coordinates)
- If no RAF is running, starts `laserRafId` pointing to `laserLoop`

`laserLoop` runs each animation frame:
1. Prune all points older than `LASER_LIFE = 1400` ms
2. If no points remain, clear the laser canvas and exit the loop
3. For each consecutive pair of points, draw a line segment with opacity proportional to how fresh the newer point is: `opacity = (age / LASER_LIFE)^0.55` — an exponential curve that keeps recent trail bright and fades quickly toward the end
4. Color: a bright white-core `rgba(255, 60, 60, opacity)` glow using `lineWidth = 3.5` and a second pass with `lineWidth = 7` at lower opacity for the bloom effect
5. `requestAnimationFrame(laserLoop)` to keep going

Because the laser canvas is `position: fixed` and sized to the visible viewport, the trail appears only within the blog reading area — it never paints outside the content column.

### 3.5 Image Addition

Images can be added two ways:

**File picker**: Clicking the image icon in the palette triggers `fileRef.current.click()`. On file select, `loadImg(file)` runs.

**Drag-and-drop**: Drop an image file directly onto `shapesCanvas`. `handleDrop` extracts the file and calls `loadImg(file, dropX, dropY)` with the canvas-space coordinates of the drop.

`loadImg(file, dropX?, dropY?)`:
1. Creates a `blob:` URL and loads it into a temporary `Image` element
2. Scales down to `MAX_IMG = 800` px on the longest side (preserving aspect ratio)
3. Draws it into a temporary `<canvas>` and converts to a JPEG data URL at 0.85 quality — this normalizes format and size
4. Pre-loads the result into `imgCache` (a `Map<src, HTMLImageElement>`) so it can be drawn instantly
5. Sets `pendingImg` state: a `PendingImg` with position centered on the drop point (or centered in the visible viewport if no drop position)

**Pending image**: While `pendingImg` is set:
- The image renders with a dashed border and four circular resize handles at the corners
- Mouse down on a handle starts a resize action (`imgAction: { kind: "resize", corner, ... }`)
- Mouse down inside the image starts a move action (`imgAction: { kind: "move", ... }`)
- Mouse down outside the image calls `commitPendingImg()`, finalizing the shape
- A "✓ Place" button also appears in the palette to commit

`commitPendingImg()` pushes an `ImageShape` onto the undo stack and clears `pendingImg`.

### 3.6 Undo / Redo / Clear

The undo stack is `WBData[]` (an array of complete shape snapshots):
- `stack: WBData[]` — array of states
- `stackIdx: number` — current position in the stack

`pushShape(shape)`: appends to the stack truncated at `stackIdx + 1` (clears redo history), increments `stackIdx`. Only final committed shapes go on the stack — intermediate `live.current` frames do not.

`replaceShape(shape)`: replaces the shape with the same `id` in `stack[stackIdx]` (used when editing an existing text shape).

`undoShape()`: decrements `stackIdx`, updates `shapes` to `stack[stackIdx]`.

`redoShape()`: increments `stackIdx`, updates `shapes` to `stack[stackIdx]`.

`clearAll()`: resets stack to `[[]]`, `stackIdx` to 0, clears shapes and canvas.

Keyboard shortcuts are wired in `PostDetailClient`:
- `Ctrl/Cmd + Z` → undo
- `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` → redo
- `Escape` → deactivate drawing mode

### 3.7 Cite Tokens in Whiteboard Text

Whiteboard `TextShape.text` uses the same `[CITE:...]` token format as post-it notes. The text tool's `contentEditable` div shows a **Quote** button above it:

1. User types some text, then clicks Quote
2. `onStartCitePick()` is called (same cite-pick flow as post-it notes — enters cite-pick mode, waits for user to click a paragraph or block)
3. The resolved `WBCiteRef` is appended to `textCites` state
4. When the text is committed, cite tokens are appended after the plain text: `plain + "\n" + textCites.map(makeCiteToken).join("")`

A `wbCiteRef` ref guards against `onBlur` firing and committing the text while the cite-pick promise is in flight.

**Displaying cites in whiteboard text**: When `drawShape` renders a `TextShape`, it splits on `\n` and renders each line. Lines that are cite tokens are rendered as the snippet text in a lighter color/smaller size — functionally they appear as inline references.

**Clicking cite cards in whiteboard text**: Not applicable in the standalone canvas (it's a bitmap). The cite cards are only interactive in the overlay's text editor UI while the text box is open. Committed text in the canvas is just rendered pixels.

### 3.8 Floating Tool Palette

The palette (`ovl-wb-palette`) is a compact draggable panel:

- Default position: top-left of the visible area (`vBounds.left + 10`, `vBounds.top + 10`)
- Draggable by the header row (`ovl-wb-palette-header`) using `onPaletteHeaderDown` — same global mousemove/mouseup pattern as post-it dragging; stores position in `palettePos` state
- Structure:
  - **Header row**: "Draw" label + optional "Canvas" button (opens side whiteboard panel) + optional "→ Board" button (copies overlay shapes to side canvas) + × (exit drawing mode)
  - **Tool row**: one button per tool (Pen, Line, Arrow, Rect, Ellipse, Eraser, Text, Laser, Image)
  - **Color row**: 8 color swatches
  - **Size row**: 4 size buttons (rendered as filled circles of the corresponding size)
  - **Action row**: Undo ↩, Redo ↪, Clear ✕, optionally "✓ Place" (when pending image), optionally Save

The palette's mouse events are stopped from propagating to the canvas (`onMouseDown: e.stopPropagation()`), so clicking palette buttons doesn't accidentally start a drawing stroke.

### 3.9 Side Canvas Panel

Separate from the overlay, a full `Whiteboard` component can be opened in a side panel:

- Triggered by the "Canvas" button in the overlay palette header, or the "Side Canvas" button in the post header
- `Whiteboard` is a self-contained component with its own 2200×2800 fixed-size canvas, scrollable within its container
- It accepts `onSave` and `initialShapes` props
- "→ Board" in the overlay copies all current overlay shapes into the side canvas via `onSendToSideCanvas`
- The side canvas has its own save button within the palette (no separate "Save Drawing" button outside)

### 3.10 Persistence & Save

**Overlay whiteboard** shapes are saved to the server per user per post:
- `GET /api/posts/<postId>/whiteboard` → `{ shapes: WBData }`
- `PUT /api/posts/<postId>/whiteboard` with `{ shapes: WBData }` body

Persistence is triggered by:
- Clicking the "Save ●" button inside the palette (only shown when `dirty = true`)
- An external `saveRequest` prop (a counter that increments when the page wants to trigger a save programmatically)

`dirty` is set to `true` whenever any shape is committed or the canvas is cleared; it resets to `false` after a successful save.

The save button shows three states: `"Save ●"` (unsaved changes), `"Saving…"` (in flight), `"✓ Saved"` (up to date).

**Images are embedded as JPEG data URLs** directly in `WBData` — there is no separate image upload endpoint. This means large numbers of images can make the saved JSON large; the 800 px limit and 0.85 JPEG quality are the mitigations.

### 3.11 BlogOverlayWhiteboard Wrapper

`BlogOverlayWhiteboard` is a thin wrapper around `OverlayWhiteboard` that handles the load/save API calls:

```tsx
export function BlogOverlayWhiteboard({ postId, isLoggedIn, ... }) {
  const [shapes, setShapes] = useState<WBData | null>(null);
  // Fetches shapes on mount; renders null until loaded (avoids flash)
  // save() PUTs shapes back to API
  return <OverlayWhiteboard key={`ovl-wb-${postId}`} initialShapes={shapes} onSave={save} ... />;
}
```

The `key` prop includes `postId` so navigating between posts unmounts and remounts cleanly.

Logged-out users get `onSave={undefined}` — the overlay is still functional for the session, but changes are not persisted.

---

## 4. PDF Viewer Annotations

### 4.1 PDF Cite Flash Highlight

When a cite card pointing to a PDF region is clicked, the PDF viewer's imperative `flash(rects)` API is called:

```ts
// Called on the PdfViewer ref
handle.current.flash(rects: PdfCiteRect[])
```

`PdfCiteRect` per rectangle:
```ts
type PdfCiteRect = {
  pageIndex: number;
  top: number;    // percentage within the page
  left: number;   // percentage within the page
  width: number;  // percentage
  height: number; // percentage
};
```

Inside `PdfViewer`:
1. `setPdfOpen(true)` — ensures the viewer is expanded
2. Clears any existing flash timeout
3. Sets `flashAreas` state to the new rects
4. Sets a 2500 ms timeout to clear `flashAreas` (the animation duration)
5. Increments `flashTrigger` (counter state) to signal the `useEffect` to jump to the page
6. `useEffect` on `[pdfOpen, flashTrigger]`: waits 600 ms then calls `jumpToPage(flashPageRef.current)` via the `defaultLayoutPlugin`'s page navigation instance

Highlights are rendered via the `renderHighlights` plugin API from `@react-pdf-viewer/highlight`:
```tsx
renderHighlights: (props) => (
  <div>
    {/* ... existing annotation highlights ... */}
    {flashAreas
      .filter(r => r.pageIndex === props.pageIndex)
      .map((r, i) => (
        <div
          key={`flash-${i}`}
          className="pdf-cite-flash"
          style={props.getCssProperties(
            { pageIndex: r.pageIndex, top: r.top, left: r.left, width: r.width, height: r.height },
            props.rotation
          )}
        />
      ))
    }
  </div>
)
```

`props.getCssProperties()` converts the percentage-based rect to `position:absolute` CSS with correct `top`/`left`/`width`/`height` in percentage units, accounting for page rotation. This is the library's own coordinate system — no fragile DOM measurement needed.

The `.pdf-cite-flash` CSS class applies a 2.5 s animation: opaque yellow → transparent, with a box-shadow glow that fades simultaneously.

### 4.2 PDF Sticky Notes

The PDF viewer supports inline comments on text selections:

1. User selects text in the PDF
2. A "Comment" tooltip appears (provided by `@react-pdf-viewer/highlight`)
3. Clicking "Comment" calls `onComment(blockId, label)` on the PDF viewer
4. This opens a comment panel in the sidebar (via `openTarget({ kind: "block", blockId, label })`)
5. The panel shows the comment thread for that PDF block (not per-region, per-block)

Comments on PDF blocks are stored server-side alongside regular post comments, identified by `blockId`.

---

## 5. CSS & Animation Notes

### Post-It Cards

```css
.postit-card {
  position: absolute;       /* within the article container */
  width: 220px;
  min-height: 160px;
  border-radius: 3px;
  box-shadow: 2px 3px 12px rgba(0,0,0,0.18);
  /* background and transform (rotation) set inline */
}

.postit-fold {
  /* pseudo-triangle in the bottom-right corner, pure CSS */
  position: absolute; bottom: 0; right: 0;
  width: 0; height: 0;
  border-style: solid;
  border-width: 0 0 18px 18px;
  border-color: transparent transparent rgba(0,0,0,0.08) transparent;
}
```

### PDF Cite Flash

```css
@keyframes pdf-cite-flash-anim {
  0%   { background: rgba(252, 211, 30, 0.75); box-shadow: 0 0 0 3px rgba(220,160,0,0.55); }
  60%  { background: rgba(252, 211, 30, 0.45); box-shadow: 0 0 0 2px rgba(220,160,0,0.25); }
  100% { background: rgba(252, 211, 30, 0.0);  box-shadow: none; }
}
.pdf-cite-flash {
  position: absolute;
  border-radius: 3px;
  pointer-events: none;
  mix-blend-mode: multiply;
  animation: pdf-cite-flash-anim 2.5s ease-out forwards;
  z-index: 20;
}
```

`mix-blend-mode: multiply` means the yellow highlight blends with the PDF page color rather than covering it opaquely — text remains fully legible.

### Cite Cards

Cite cards (`cite-card`) are small pill buttons rendered inside post-it notes and whiteboard text editors:
- Quote icon (SVG) on the left
- Truncated snippet text (max 55–60 chars) in the middle
- Right-chevron arrow on the right
- On hover: subtle background tint
- Clicking navigates back to the source via `onCiteClick`

### Overlay Canvas z-indices

| Layer | z-index | Notes |
|-------|---------|-------|
| Blog post content | 1 | Normal document flow |
| Overlay shapes canvas | 5 | Above content, scrolls with it |
| Post-it notes | 10+ | Above canvas; per-note zIndex managed dynamically |
| Laser canvas | 16 | Fixed, above post-it notes |
| Text editor overlay | 22 | Highest; appears above everything while text tool is active |
| Cite-pick banner | 30 | Full-width top banner during pick mode |
