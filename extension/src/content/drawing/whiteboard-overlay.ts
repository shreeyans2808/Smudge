import { getShadowRoot } from "../shadow-root";
import { getViewPos } from "./coords";
import { drawAllShapes, drawPenSegment, drawShape, translateShape } from "./shapes";
import { hitTestShape, getShapeBounds, rectsIntersect, type Rect } from "./hit-test";
import { ensureImageLoaded, pruneImageCache } from "./image-cache";
import { LaserPointer } from "./laser";
import { CoverManager } from "./cover";
import { UndoRedoStack } from "./undo-redo";
import { Palette, type Tool } from "./palette";
import { joinTextAndCites, parseNoteContent } from "../quoting/cite";
import {
  anchorAt,
  contentPosToViewport,
  detectScrollContainer,
  effectiveScrollX,
  effectiveScrollY,
  findScrollableAncestor,
  getPrimaryAnchor,
  getScrollContainer,
  getSpace,
  onScrollOrResize,
  pointInRegion,
  toContentPos,
} from "../scroll-container";
import { COLORS, SIZES, MAX_IMAGE_SIDE } from "../../shared/types";
import type { Anchor, WBData, WBShape, PenShape, LineShape, TextShape, ImageShape, CiteRef } from "../../shared/types";

type GroupMove = { shapes: WBShape[]; startX: number; startY: number }; // start in viewport px
type Frame = { source?: HTMLCanvasElement; exclude?: Set<string>; previews?: WBShape[] };
type Marquee = { startX: number; startY: number; curX: number; curY: number }; // viewport px
type Corner = "nw" | "ne" | "sw" | "se";
type ImageResize = { shape: ImageShape; corner: Corner; fixedX: number; fixedY: number; origW: number; origH: number };
const OPPOSITE_CORNER: Record<Corner, Corner> = { nw: "se", ne: "sw", sw: "ne", se: "nw" };
const HANDLE_SIZE = 9;
const HANDLE_GRAB_RADIUS = 10;
const MIN_IMAGE_SIZE = 24;

function imageCornerPoint(shape: ImageShape, corner: Corner): [number, number] {
  const x = corner === "nw" || corner === "sw" ? shape.x : shape.x + shape.w;
  const y = corner === "nw" || corner === "ne" ? shape.y : shape.y + shape.h;
  return [x, y];
}

export class WhiteboardOverlay {
  private shapesCanvas: HTMLCanvasElement;
  private laserCanvas: HTMLCanvasElement;
  private fileInput: HTMLInputElement;
  private ctx: CanvasRenderingContext2D;
  // shapesCanvas itself (the on-screen, DOM-attached, GPU-composited one) is
  // sized to the *viewport*, not the page — see the CSS comment. It's just
  // a "window" that always shows whatever part of committedCanvas the
  // current scroll position lines up with; scrolling repaints it (see the
  // "scroll" listener below), same as resizing does.
  //
  // Off-screen: holds a pre-rendered bitmap of every *committed* shape, at
  // full page size, rebuilt only when the shape list actually changes
  // (undo/redo/add/move commit/resize) — never once per frame. Being
  // off-screen and never inserted into the DOM, its size doesn't cost
  // anything to composite; it's read from with small drawImage() sub-rects,
  // never rendered as a whole.
  private committedCanvas: HTMLCanvasElement;
  private committedCtx: CanvasRenderingContext2D;
  // Same idea, built once at the start of a group-move drag: a snapshot of
  // every shape NOT being moved, so dragging a selection doesn't have to
  // redraw the rest of the page's shapes on every frame either.
  private othersCache: HTMLCanvasElement | null = null;
  // Viewport-sized scratch layer: shapes anchored to an inner scroll region
  // are drawn here first (so an eraser stroke only affects its own region's
  // shapes) and then composited onto the screen clipped to that region.
  private scratch: HTMLCanvasElement;
  private scratchCtx: CanvasRenderingContext2D;
  private lastPrimary: string | null = null;
  private textAnchor: Anchor;
  private laser: LaserPointer;
  private covers = new CoverManager();
  private coverDuration = 10000;
  private covering = false;
  private undoRedo: UndoRedoStack;
  private palette: Palette | null = null;
  private active = false;
  private tool: Tool = "select";
  private color: string = COLORS[0]!;
  private size: number = SIZES[1]!;
  private live: PenShape | LineShape | null = null;
  private drawing = false;
  private moving: GroupMove | null = null;
  private resizing: ImageResize | null = null;
  private marquee: Marquee | null = null;
  private selectedIds = new Set<string>();
  private textEditor: HTMLElement | null = null;
  private textCites: CiteRef[] = [];
  private editingTextId: string | null = null;
  private resizeObserver: ResizeObserver;
  private resizeTimer = 0;
  private onDirty: (shapes: WBData) => void;
  private onSaveRequested: () => void;
  private pendingMoveEvent: MouseEvent | null = null;
  private moveScheduled = false;
  private scrollScheduled = false;

  constructor(
    initialShapes: WBData,
    onDirty: (shapes: WBData) => void,
    onSaveRequested: () => void,
    private onHighlightToolChange: (active: boolean) => void,
  ) {
    this.onDirty = onDirty;
    this.onSaveRequested = onSaveRequested;
    // Detected proactively (not just lazily on first mouse interaction) so
    // the committed canvas is sized against the right scrollable area from
    // the start, rather than needing a scroll/interaction to correct it.
    detectScrollContainer();
    const root = getShadowRoot();
    const layer = document.createElement("div");
    layer.id = "sd-canvas-layer";
    root.appendChild(layer);

    this.shapesCanvas = document.createElement("canvas");
    this.shapesCanvas.className = "sd-shapes-canvas";
    layer.appendChild(this.shapesCanvas);
    this.ctx = this.shapesCanvas.getContext("2d")!;

    this.committedCanvas = document.createElement("canvas");
    this.committedCtx = this.committedCanvas.getContext("2d")!;
    this.scratch = document.createElement("canvas");
    this.scratchCtx = this.scratch.getContext("2d")!;

    this.laserCanvas = document.createElement("canvas");
    this.laserCanvas.className = "sd-laser-canvas";
    layer.appendChild(this.laserCanvas);
    this.laser = new LaserPointer(this.laserCanvas);

    this.fileInput = document.createElement("input");
    this.fileInput.type = "file";
    this.fileInput.accept = "image/*";
    this.fileInput.style.display = "none";
    this.fileInput.addEventListener("change", () => void this.handleFileSelected());
    root.appendChild(this.fileInput);

    this.undoRedo = new UndoRedoStack(initialShapes, () => {
      this.refreshCommitted();
      this.redrawWithSelection();
      this.onDirty(this.undoRedo.current);
      this.palette?.setSaveState("dirty");
      pruneImageCache(
        new Set(
          this.undoRedo.current
            .filter((s): s is ImageShape => s.t === "image")
            .map((s) => s.src),
        ),
      );
    });

    this.resizeObserver = new ResizeObserver(() => {
      // Trailing-edge debounce, not just one-per-frame: a burst of many
      // resize events in a row (e.g. a PDF appending its pages one at a
      // time over a couple of seconds) used to trigger a full canvas
      // resize-and-redraw on nearly every frame throughout the whole
      // burst. Waiting for the burst to settle means exactly one redraw.
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => this.resizeCommittedCanvas(), 350);
    });
    this.resizeObserver.observe(document.body);
    // Single handler for window resize, window scroll, AND — once
    // scroll-container.ts detects one — an inner container's own scroll
    // (chat-style SPAs like ChatGPT/Claude scroll a big inner <div> instead
    // of the window, which this module detects; see its comment for why
    // that matters everywhere page-space coordinates are used). Resizing is
    // cheap to re-check unconditionally (both methods bail out immediately
    // if nothing actually changed size). The repaint itself stays
    // rAF-throttled since scroll can fire much more often than a frame.
    onScrollOrResize(() => {
      // The legacy "primary" scroll area can be discovered after load (SPAs
      // render their scroller late), which changes which shapes live in the
      // cached bitmap.
      const primary = getPrimaryAnchor();
      if (primary !== this.lastPrimary) {
        this.lastPrimary = primary;
        this.refreshCommitted();
      }
      this.resizeShapesCanvas();
      this.resizeLaserCanvas();
      this.resizeCommittedCanvas();
      if (this.scrollScheduled) return;
      this.scrollScheduled = true;
      requestAnimationFrame(() => {
        this.scrollScheduled = false;
        this.redrawWithSelection();
      });
    });

    this.lastPrimary = getPrimaryAnchor();
    this.resizeCommittedCanvas();
    this.resizeShapesCanvas();
    this.resizeLaserCanvas();
    this.wireCanvasEvents();
    // Regions can appear/move without any scroll event (late-rendering SPAs,
    // layout shifts), so periodically re-sync anything anchored to one.
    window.setInterval(() => {
      if (this.undoRedo.current.some((sh) => !this.isCommitted(sh))) this.redrawWithSelection();
    }, 1000);
  }

  setSaveState(state: "saved" | "saving" | "dirty"): void {
    this.palette?.setSaveState(state);
  }

  // The on-screen canvas: sized to the viewport, never the page — see the
  // class-level comment on committedCanvas for why.
  private resizeShapesCanvas(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.shapesCanvas.width !== w || this.shapesCanvas.height !== h) {
      this.shapesCanvas.width = w;
      this.shapesCanvas.height = h;
      this.scratch.width = w;
      this.scratch.height = h;
      this.redrawWithSelection();
    }
  }

  // The off-screen bitmap: sized to the whole scrollable area, exactly like
  // the old on-screen canvas used to be. Measured against document.body, not
  // document.documentElement: our overlay host is appended as a sibling of
  // <body> (so it survives SPA body-replacements), but that also means if we
  // measured against documentElement, our own canvas's size would feed back
  // into the very scrollHeight we're reading — a self-reinforcing resize
  // loop that gets more visible the more overlay content exists. When a
  // scroll container is detected (see scroll-container.ts), its own
  // scrollWidth/Height is what actually bounds "content space" instead —
  // document.body on those pages is usually just one viewport tall, since
  // it's the inner container that actually holds all the scrollable content.
  private resizeCommittedCanvas(): void {
    const container = getScrollContainer();
    const w = container ? container.scrollWidth : document.body.scrollWidth;
    const h = container ? container.scrollHeight : document.body.scrollHeight;
    if (this.committedCanvas.width !== w || this.committedCanvas.height !== h) {
      this.committedCanvas.width = w;
      this.committedCanvas.height = h;
      this.refreshCommitted();
      this.redrawWithSelection();
    }
  }

  private resizeLaserCanvas(): void {
    this.laserCanvas.width = window.innerWidth;
    this.laserCanvas.height = window.innerHeight;
  }

  // Shapes in the cached full-page bitmap: legacy ones (no anchor), the
  // window's when the window is the primary scroller, and those anchored to
  // the detected primary scroll area. Everything else is drawn live per
  // frame, clipped to its own scroll region (see drawBySpace).
  private isCommitted(s: WBShape): boolean {
    if (s.anchor === undefined) return true;
    const primary = getPrimaryAnchor();
    if (s.anchor === "w") return primary === null;
    return s.anchor === primary;
  }

  private committedShapes(list: WBShape[] = this.undoRedo.current): WBShape[] {
    return list.filter((sh) => this.isCommitted(sh));
  }

  /** Replace the whole shape list after a re-fetch (re-signed-in, re-synced with the server). */
  reload(shapes: WBData): void {
    this.undoRedo.reset(shapes);
    this.refreshCommitted();
    this.redrawWithSelection();
  }

  // Runs `fn` with the canvas translated so content-space coordinates of
  // `anchor`'s region land in the right place, clipped to that region.
  private withSpace(anchor: Anchor, fn: () => void, clip = true): void {
    const space = getSpace(anchor);
    if (!space) return;
    this.ctx.save();
    if (clip) {
      this.ctx.beginPath();
      this.ctx.rect(space.clip.x, space.clip.y, space.clip.w, space.clip.h);
      this.ctx.clip();
    }
    this.ctx.translate(-space.ox, -space.oy);
    fn();
    this.ctx.restore();
  }

  // Draws shapes grouped by scroll region, each group on the scratch layer
  // and then composited through its region's clip rect.
  private drawBySpace(shapes: WBShape[]): void {
    const groups = new Map<Anchor, WBShape[]>();
    for (const sh of shapes) {
      const list = groups.get(sh.anchor);
      if (list) list.push(sh);
      else groups.set(sh.anchor, [sh]);
    }
    for (const [anchor, list] of groups) {
      const space = getSpace(anchor);
      if (!space || space.clip.w <= 0 || space.clip.h <= 0) continue;
      const sctx = this.scratchCtx;
      sctx.clearRect(0, 0, this.scratch.width, this.scratch.height);
      sctx.save();
      sctx.translate(-space.ox, -space.oy);
      for (const sh of list) drawShape(sctx, sh, () => this.redrawWithSelection());
      sctx.restore();
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.rect(space.clip.x, space.clip.y, space.clip.w, space.clip.h);
      this.ctx.clip();
      this.ctx.drawImage(this.scratch, 0, 0);
      this.ctx.restore();
    }
  }

  // The expensive pass: walks every committed shape and rasterizes it into
  // the off-screen bitmap. Only called when the shape list (or canvas size)
  // actually changes — never per frame during an interaction.
  private refreshCommitted(): void {
    drawAllShapes(
      this.committedCtx,
      this.committedShapes(),
      this.committedCanvas.width,
      this.committedCanvas.height,
      // An image shape not yet decoded when this pass ran gets a callback
      // once it finishes loading — re-run both passes so it actually shows
      // up, instead of leaving a blank gap where it belongs.
      () => {
        this.refreshCommitted();
        this.redrawWithSelection();
      },
    );
  }

  // Snapshot of the committed shapes NOT being dragged, so a drag doesn't
  // re-rasterize the rest of the page on every frame.
  private buildOthersCache(excludeIds: Set<string>): void {
    const cache = document.createElement("canvas");
    cache.width = this.committedCanvas.width;
    cache.height = this.committedCanvas.height;
    const others = this.committedShapes(this.undoRedo.current.filter((sh) => !excludeIds.has(sh.id)));
    drawAllShapes(cache.getContext("2d")!, others, cache.width, cache.height);
    this.othersCache = cache;
  }

  // The cheap pass: blits the viewport-sized window of the cached bitmap
  // that the current scroll position lines up with, draws region-anchored
  // shapes on top, then overlays selection outlines / marquee. Safe to call
  // every frame — cost is proportional to the viewport, not the page.
  private redrawWithSelection(f: Frame = {}): void {
    const vw = this.shapesCanvas.width;
    const vh = this.shapesCanvas.height;
    this.ctx.clearRect(0, 0, vw, vh);
    this.ctx.drawImage(f.source ?? this.committedCanvas, effectiveScrollX(), effectiveScrollY(), vw, vh, 0, 0, vw, vh);
    const exclude = f.exclude;
    this.drawBySpace(this.undoRedo.current.filter((sh) => !this.isCommitted(sh) && !exclude?.has(sh.id)));
    if (f.previews) this.drawBySpace(f.previews);

    if (this.tool === "select") {
      const outlined = f.previews ?? this.undoRedo.current.filter((sh) => this.selectedIds.has(sh.id));
      for (const sh of outlined) this.withSpace(sh.anchor, () => this.drawOutline(getShapeBounds(sh, this.ctx)));
      // A single selected image also gets corner handles to resize it by.
      if (outlined.length === 1 && outlined[0]!.t === "image") {
        const only = outlined[0] as ImageShape;
        this.withSpace(only.anchor, () => this.drawImageHandles(only));
      }
    }
    this.drawMarquee();
  }

  private drawImageHandles(shape: ImageShape): void {
    this.ctx.save();
    this.ctx.fillStyle = "#ffffff";
    this.ctx.strokeStyle = "#1a1a1a";
    this.ctx.lineWidth = 1.5;
    for (const corner of ["nw", "ne", "sw", "se"] as const) {
      const [cx, cy] = imageCornerPoint(shape, corner);
      this.ctx.beginPath();
      this.ctx.rect(cx - HANDLE_SIZE / 2, cy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
      this.ctx.fill();
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  private hitImageHandle(shape: ImageShape, x: number, y: number): Corner | null {
    for (const corner of ["nw", "ne", "sw", "se"] as const) {
      const [cx, cy] = imageCornerPoint(shape, corner);
      if (Math.hypot(x - cx, y - cy) <= HANDLE_GRAB_RADIUS) return corner;
    }
    return null;
  }

  // Shared by the live preview (onMove) and the committed result (onUp) so
  // they can never disagree. Resizing is proportional (the aspect ratio
  // from when the drag started is preserved) — dragging a corner scales by
  // whichever axis moved more, same as most image editors' corner handles.
  private computeResizedImage(r: ImageResize, x: number, y: number): ImageShape {
    const rawW = Math.max(1, Math.abs(x - r.fixedX));
    const rawH = Math.max(1, Math.abs(y - r.fixedY));
    const scale = Math.abs(rawW - r.origW) > Math.abs(rawH - r.origH) ? rawW / r.origW : rawH / r.origH;
    const w = Math.max(MIN_IMAGE_SIZE, r.origW * scale);
    const h = Math.max(MIN_IMAGE_SIZE, r.origH * scale);
    const x2 = r.corner === "ne" || r.corner === "se" ? r.fixedX : r.fixedX - w;
    const y2 = r.corner === "sw" || r.corner === "se" ? r.fixedY : r.fixedY - h;
    return { ...r.shape, x: x2, y: y2, w, h };
  }

  private drawOutline(b: Rect): void {
    this.ctx.save();
    this.ctx.strokeStyle = "#1a1a1a";
    this.ctx.lineWidth = 1.5;
    this.ctx.setLineDash([5, 3]);
    this.ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
    this.ctx.restore();
  }

  private drawMarquee(): void {
    if (!this.marquee) return;
    const { startX, startY, curX, curY } = this.marquee;
    const x = Math.min(startX, curX);
    const y = Math.min(startY, curY);
    const w = Math.abs(curX - startX);
    const h = Math.abs(curY - startY);
    this.ctx.save();
    this.ctx.fillStyle = "rgba(26, 26, 26, 0.07)";
    this.ctx.strokeStyle = "#1a1a1a";
    this.ctx.lineWidth = 1;
    this.ctx.setLineDash([4, 3]);
    this.ctx.fillRect(x, y, w, h);
    this.ctx.strokeRect(x, y, w, h);
    this.ctx.restore();
  }

  toggle(): void {
    this.active = !this.active;
    this.shapesCanvas.classList.toggle("sd-active", this.active);
    if (this.active) {
      this.palette = new Palette({
        onToolChange: (tool) => {
          const wasHighlight = this.tool === "highlight";
          this.tool = tool;
          if (tool !== "select") this.selectedIds.clear();
          this.updateCursor();
          this.redrawWithSelection();
          if (tool === "highlight" && !wasHighlight) this.onHighlightToolChange(true);
          else if (tool !== "highlight" && wasHighlight) this.onHighlightToolChange(false);
        },
        onCoverDurationChange: (ms) => (this.coverDuration = ms),
        onColorChange: (color) => (this.color = color),
        onSizeChange: (size) => {
          this.size = size;
          this.updateCursor();
        },
        onUndo: () => this.undoRedo.undo(),
        onRedo: () => this.undoRedo.redo(),
        onClear: () => {
          this.selectedIds.clear();
          this.undoRedo.clearAll();
        },
        onClose: () => this.toggle(),
        onInsertImage: () => this.fileInput.click(),
        onSave: () => this.onSaveRequested(),
      });
      this.updateCursor();
    } else {
      this.palette?.destroy();
      this.palette = null;
      this.laser.clear();
      this.covers.clearAll();
      this.covering = false;
      this.selectedIds.clear();
      this.moving = null;
      this.marquee = null;
      if (this.tool === "highlight") this.onHighlightToolChange(false);
      this.shapesCanvas.style.pointerEvents = "";
    }
  }

  // Eraser gets a circular cursor sized to the current brush width so you
  // can see what you're about to erase (a plain crosshair made it look like
  // nothing was happening on a blank area of the canvas). Other tools get a
  // plain crosshair to make it clear draw mode is active. Highlight is its
  // own case: it needs real page interaction to work at all (selecting
  // text), so the canvas — which otherwise captures every pointer event
  // while active — has to get out of the way entirely instead of just
  // changing its cursor.
  private updateCursor(): void {
    if (this.tool === "highlight") {
      this.shapesCanvas.style.pointerEvents = "none";
      this.shapesCanvas.style.cursor = "";
      return;
    }
    this.shapesCanvas.style.pointerEvents = "";
    if (this.tool === "select") {
      this.shapesCanvas.style.cursor = "default";
      return;
    }
    if (this.tool !== "eraser") {
      this.shapesCanvas.style.cursor = "crosshair";
      return;
    }
    const d = Math.max(8, this.size * 2);
    const r = d / 2 - 1;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${r}" fill="rgba(255,255,255,0.35)" stroke="#333" stroke-width="1.5"/></svg>`;
    const url = `data:image/svg+xml;base64,${btoa(svg)}`;
    this.shapesCanvas.style.cursor = `url('${url}') ${d / 2} ${d / 2}, crosshair`;
  }

  isActive(): boolean {
    return this.active;
  }

  undo(): void {
    if (this.active) this.undoRedo.undo();
  }

  redo(): void {
    if (this.active) this.undoRedo.redo();
  }

  deleteSelected(): void {
    if (!this.active || this.tool !== "select" || this.selectedIds.size === 0) return;
    this.undoRedo.removeMany(this.selectedIds);
    this.selectedIds.clear();
  }

  private wireCanvasEvents(): void {
    this.shapesCanvas.addEventListener("mousedown", (e) => this.onDown(e));
    this.shapesCanvas.addEventListener("mousemove", (e) => this.scheduleMove(e));
    window.addEventListener("mouseup", (e) => this.onUp(e));
    this.shapesCanvas.addEventListener("mouseleave", (e) => this.onLeave(e));
    this.shapesCanvas.addEventListener(
      "wheel",
      (e) => {
        // The canvas covers the full viewport and captures every wheel
        // event while active, so without this it always scrolled the
        // window — completely ignoring whatever's actually under the
        // cursor. On any page with its own inner scrolling region (a chat
        // pane, a sidebar — very common on SPAs), that meant scrolling over
        // that region did nothing to it and moved the whole page instead.
        // Finding the real element under the cursor (canvas briefly out of
        // the way, same trick as forwardClickToPage) and scrolling its
        // nearest scrollable ancestor instead fixes that generally, not
        // just for the one primary container scroll-container.ts detects.
        e.preventDefault();
        this.shapesCanvas.style.pointerEvents = "none";
        const target = document.elementFromPoint(e.clientX, e.clientY);
        this.shapesCanvas.style.pointerEvents = "";
        const scrollEl = findScrollableAncestor(target);
        if (scrollEl) scrollEl.scrollBy(e.deltaX, e.deltaY);
        else window.scrollBy(e.deltaX, e.deltaY);
      },
      { passive: false },
    );
  }

  // Topmost shape under a viewport point, testing each shape in its own
  // region's coordinates (and only where that region is actually visible).
  private hitTestAt(clientX: number, clientY: number): WBShape | null {
    const shapes = this.undoRedo.current;
    for (let i = shapes.length - 1; i >= 0; i--) {
      const sh = shapes[i]!;
      if (!pointInRegion(sh.anchor, clientX, clientY)) continue;
      const [x, y] = toContentPos(clientX, clientY, sh.anchor);
      if (hitTestShape([sh], x, y, this.ctx)) return sh;
    }
    return null;
  }

  private onDown(e: MouseEvent): void {
    if (!this.active) return;
    // Without this, the browser's default mousedown handling (which runs
    // right after our listener) can steal focus back from a just-created
    // contentEditable text box, or kick off native drag/text-selection —
    // both make the canvas feel broken.
    e.preventDefault();

    // That same preventDefault() also blocks the browser's normal "clicking
    // elsewhere blurs the focused element" behavior, since blurring is part
    // of the default action it just suppressed. Without handling this
    // explicitly, clicking on the canvas to finish editing text often
    // wouldn't actually commit it — blur() is called here so it does, and
    // this click is treated as "just closing the editor," not also the
    // start of a new action (drawing/selecting) underneath it.
    if (this.textEditor) {
      this.textEditor.blur();
      return;
    }

    if (this.tool === "cover") {
      this.covering = true;
      this.covers.begin(e.clientX, e.clientY, this.color);
      return;
    }

    if (this.tool === "select") {
      if (this.selectedIds.size === 1) {
        const only = this.undoRedo.current.find((sh) => this.selectedIds.has(sh.id));
        if (only?.t === "image") {
          const [px, py] = toContentPos(e.clientX, e.clientY, only.anchor);
          const corner = this.hitImageHandle(only, px, py);
          if (corner) {
            const [fx, fy] = imageCornerPoint(only, OPPOSITE_CORNER[corner]);
            this.resizing = { shape: only, corner, fixedX: fx, fixedY: fy, origW: only.w, origH: only.h };
            this.buildOthersCache(new Set([only.id]));
            return;
          }
        }
      }

      const hit = this.hitTestAt(e.clientX, e.clientY);
      if (hit) {
        if (e.shiftKey) {
          if (this.selectedIds.has(hit.id)) this.selectedIds.delete(hit.id);
          else this.selectedIds.add(hit.id);
          this.redrawWithSelection();
          return;
        }
        if (!this.selectedIds.has(hit.id)) this.selectedIds = new Set([hit.id]);
        const shapes = this.undoRedo.current.filter((sh) => this.selectedIds.has(sh.id));
        this.moving = { shapes, startX: e.clientX, startY: e.clientY };
        this.buildOthersCache(this.selectedIds);
        return;
      }
      if (!e.shiftKey) this.selectedIds.clear();
      this.marquee = { startX: e.clientX, startY: e.clientY, curX: e.clientX, curY: e.clientY };
      this.redrawWithSelection();
      return;
    }

    if (this.tool === "text") {
      this.openTextEditor(e);
      return;
    }
    if (this.tool === "laser") return; // laser only cares about move
    // Never actually reached in practice (the canvas has pointer-events:none
    // while this tool is active, see updateCursor()), but needed so the
    // shape-literal branch below can still narrow to exactly the line/arrow/
    // rect/ellipse shapes it constructs.
    if (this.tool === "highlight") return;
    // The shape belongs to whichever scroll region it starts in, and its
    // coordinates are relative to that region's content.
    const anchor = anchorAt(e.clientX, e.clientY);
    const [x, y] = toContentPos(e.clientX, e.clientY, anchor);
    this.drawing = true;
    if (this.tool === "pen" || this.tool === "eraser") {
      this.live = { id: crypto.randomUUID(), anchor, t: this.tool, pts: [[x, y]], color: this.color, sz: this.size };
    } else {
      this.live = { id: crypto.randomUUID(), anchor, t: this.tool, x1: x, y1: y, x2: x, y2: y, color: this.color, sz: this.size };
    }
  }

  // mousemove can fire far more often than the screen can paint (well over
  // 60/s on a high-poll-rate mouse or trackpad), but onMove() below does a
  // full canvas redraw of every shape — synchronously handling each event as
  // it arrived meant redoing that full-canvas work many times more than any
  // frame could actually show, and the cost grows with the number of shapes
  // already on the page. Coalescing to the latest event and running at most
  // once per animation frame caps the redraw rate to what can actually be
  // seen, regardless of how fast the input events arrive.
  private scheduleMove(e: MouseEvent): void {
    this.pendingMoveEvent = e;
    if (this.moveScheduled) return;
    this.moveScheduled = true;
    requestAnimationFrame(() => {
      this.moveScheduled = false;
      const pending = this.pendingMoveEvent;
      this.pendingMoveEvent = null;
      if (pending) this.onMove(pending);
    });
  }

  private onMove(e: MouseEvent): void {
    if (!this.active) return;

    if (this.resizing) {
      const r = this.resizing;
      const [x, y] = toContentPos(e.clientX, e.clientY, r.shape.anchor);
      const preview = this.computeResizedImage(r, x, y);
      this.redrawWithSelection({ source: this.othersCache ?? undefined, exclude: new Set([r.shape.id]), previews: [preview] });
      return;
    }

    if (this.marquee) {
      this.marquee.curX = e.clientX;
      this.marquee.curY = e.clientY;
      this.redrawWithSelection();
      return;
    }

    if (this.moving) {
      const moving = this.moving;
      const dx = e.clientX - moving.startX;
      const dy = e.clientY - moving.startY;
      this.redrawWithSelection({
        source: this.othersCache ?? undefined,
        exclude: new Set(moving.shapes.map((sh) => sh.id)),
        previews: moving.shapes.map((sh) => translateShape(sh, dx, dy)),
      });
      return;
    }

    if (this.tool === "laser") {
      const [vx, vy] = getViewPos(e);
      this.laser.addPoint(vx, vy);
      return;
    }
    if (this.covering) {
      this.covers.update(e.clientX, e.clientY);
      return;
    }
    if (!this.drawing || !this.live) return;
    const live = this.live;
    const [x, y] = toContentPos(e.clientX, e.clientY, live.anchor);

    if ("pts" in live) {
      // Pen/eraser: append just the new segment directly onto the canvas —
      // no clearing, no reblit, no redrawing earlier parts of the stroke.
      // Everything already on the canvas (committed shapes + the stroke so
      // far) is already correct; a segment only ever adds to it. This is
      // O(1) per frame no matter how long the stroke gets or how far it
      // travels, which a bounding-box-based region (as used below for
      // shapes with a fixed start point) can't guarantee for a long,
      // sweeping freehand stroke.
      const [px, py] = live.pts[live.pts.length - 1]!;
      live.pts.push([x, y]);
      this.withSpace(live.anchor, () => drawPenSegment(this.ctx, live, px, py, x, y));
      return;
    }

    live.x2 = x;
    live.y2 = y;
    this.redrawWithSelection();
    this.withSpace(live.anchor, () => drawShape(this.ctx, live));
  }

  private onUp(e: MouseEvent): void {
    if (this.covering) {
      this.covering = false;
      this.covers.update(e.clientX, e.clientY);
      this.covers.end(this.coverDuration);
      return;
    }
    if (this.resizing) {
      this.commitResize(e);
      return;
    }
    if (this.marquee) {
      this.commitMarquee(e);
      return;
    }
    if (this.moving) {
      this.commitMove(e);
      return;
    }
    if (!this.drawing || !this.live) {
      this.drawing = false;
      return;
    }
    this.drawing = false;
    this.undoRedo.pushShape(this.live);
    this.live = null;
  }

  private onLeave(e: MouseEvent): void {
    if (this.covering) {
      this.covering = false;
      this.covers.end(this.coverDuration);
      return;
    }
    if (this.resizing) {
      this.commitResize(e);
      return;
    }
    if (this.marquee) {
      this.commitMarquee(e);
      return;
    }
    if (this.moving) {
      this.commitMove(e);
      return;
    }
    if (this.drawing && this.live) {
      this.undoRedo.pushShape(this.live);
      this.live = null;
    }
    this.drawing = false;
  }

  private commitResize(e: MouseEvent): void {
    const r = this.resizing;
    if (!r) return;
    const [x, y] = toContentPos(e.clientX, e.clientY, r.shape.anchor);
    this.resizing = null;
    this.othersCache = null;
    this.undoRedo.replaceShape(r.shape.id, this.computeResizedImage(r, x, y));
  }

  private commitMarquee(e: MouseEvent): void {
    const marquee = this.marquee;
    if (!marquee) return;
    const vx = Math.min(marquee.startX, e.clientX);
    const vy = Math.min(marquee.startY, e.clientY);
    const rect: Rect = { x: vx, y: vy, w: Math.abs(e.clientX - marquee.startX), h: Math.abs(e.clientY - marquee.startY) };
    let hitSomething = false;
    if (rect.w > 2 || rect.h > 2) {
      for (const sh of this.undoRedo.current) {
        const space = getSpace(sh.anchor);
        if (!space || !rectsIntersect(rect, space.clip)) continue;
        // The marquee is in viewport px; compare in the shape's own region coordinates.
        const [cx, cy] = toContentPos(rect.x, rect.y, sh.anchor);
        if (rectsIntersect({ x: cx, y: cy, w: rect.w, h: rect.h }, getShapeBounds(sh, this.ctx))) {
          this.selectedIds.add(sh.id);
          hitSomething = true;
        }
      }
    }
    this.marquee = null;
    this.redrawWithSelection();

    // A plain click (not a real marquee drag) on empty space, with nothing
    // to select, is otherwise just swallowed — the canvas has to capture
    // every click to support drawing/marquee-select at all, but that means
    // the Select tool (the default the toolbar opens with) makes the whole
    // page underneath unclickable for as long as it's open, which defeats
    // the point of a tool that isn't actively drawing anything. Forwarding
    // it keeps links/buttons/videos on the page clickable while idle.
    if (rect.w <= 2 && rect.h <= 2 && !hitSomething) {
      this.forwardClickToPage(e);
    }
  }

  private forwardClickToPage(e: MouseEvent): void {
    this.shapesCanvas.style.pointerEvents = "none";
    const target = document.elementFromPoint(e.clientX, e.clientY);
    this.shapesCanvas.style.pointerEvents = ""; // back to whatever the sd-active class says
    (target as HTMLElement | null)?.click?.();
  }

  private commitMove(e: MouseEvent): void {
    const moving = this.moving;
    if (!moving) return;
    const dx = e.clientX - moving.startX;
    const dy = e.clientY - moving.startY;
    this.moving = null;
    this.othersCache = null;

    // A click (not a drag) on a single text shape opens it for editing,
    // instead of "moving" it by zero pixels. Same 4px threshold used
    // elsewhere (drag.ts) to tell a click from a drag.
    const singleShape = moving.shapes.length === 1 ? moving.shapes[0]! : null;
    if (Math.hypot(dx, dy) <= 4 && singleShape?.t === "text") {
      this.openTextEditor(e, singleShape);
      return;
    }

    this.undoRedo.replaceMany(moving.shapes.map((s) => translateShape(s, dx, dy)));
  }

  // ---------- Image tool ----------

  private async handleFileSelected(): Promise<void> {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = ""; // allow re-selecting the same file later
    if (!file) return;
    const loaded = await this.loadAndScaleImage(file);
    if (!loaded) return;

    const anchor = anchorAt(window.innerWidth / 2, window.innerHeight / 2);
    const [x, y] = toContentPos(Math.max(0, (window.innerWidth - loaded.w) / 2), Math.max(0, (window.innerHeight - loaded.h) / 2), anchor);
    const shape: ImageShape = { id: crypto.randomUUID(), anchor, t: "image", x, y, w: loaded.w, h: loaded.h, src: loaded.dataUrl };

    ensureImageLoaded(loaded.dataUrl, () => this.redrawWithSelection());
    this.undoRedo.pushShape(shape);

    this.tool = "select";
    this.palette?.setToolExternally("select");
    this.selectedIds = new Set([shape.id]);
    this.updateCursor();
    this.redrawWithSelection();
  }

  private loadAndScaleImage(file: File): Promise<{ dataUrl: string; w: number; h: number } | null> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let w = img.naturalWidth;
          let h = img.naturalHeight;
          const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(w, h));
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          // JPEG has no alpha channel — any transparent pixels get
          // flattened to solid black once encoded, which is exactly the
          // "PNG shows up with a black background" bug. Only genuinely
          // opaque source formats (regular photos) actually benefit from
          // JPEG's smaller size; anything that can carry real transparency
          // is re-encoded as PNG instead so it's preserved.
          const keepsTransparency = /^image\/(png|gif|webp|svg\+xml|bmp|x-icon)$/.test(file.type);
          const dataUrl = keepsTransparency ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.85);
          resolve({ dataUrl, w, h });
        };
        img.onerror = () => resolve(null);
        img.src = reader.result as string;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  // ---------- Text tool ----------

  private openTextEditor(e: MouseEvent, existing?: TextShape): void {
    if (this.textEditor) return;
    const anchor: Anchor = existing ? existing.anchor : anchorAt(e.clientX, e.clientY);
    this.textAnchor = anchor;
    const [px, py] = existing ? [existing.x, existing.y] : toContentPos(e.clientX, e.clientY, anchor);
    const [vx, vy] = contentPosToViewport(px, py, anchor);

    this.editingTextId = existing?.id ?? null;
    // Existing cite tokens (from before the Quote button was removed) are
    // still parsed out and re-joined on commit so old text shapes that have
    // them keep working — there's just no way to add new ones here anymore.
    const { plain, cites } = existing ? parseNoteContent(existing.text) : { plain: "", cites: [] };
    this.textCites = cites;

    const div = document.createElement("div");
    div.className = "sd-text-editor";
    div.contentEditable = "true";
    div.style.left = `${vx}px`;
    div.style.top = `${vy}px`;
    div.style.color = existing?.color ?? this.color;
    div.style.fontSize = `${existing?.fontSize ?? this.size * 4}px`;
    div.textContent = plain;
    getShadowRoot().appendChild(div);
    this.textEditor = div;
    // Deferred one tick as extra insurance on top of preventDefault() in
    // onDown(): focusing synchronously inside the mousedown handler that
    // created this element is fragile across browsers.
    requestAnimationFrame(() => div.focus());
    // Select-all so clicking straight into an existing text shape lets you
    // start typing to replace it, without needing to manually clear it first.
    if (existing) {
      requestAnimationFrame(() => {
        const range = document.createRange();
        range.selectNodeContents(div);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      });
    }

    div.addEventListener("blur", () => {
      this.commitText(px, py, existing?.fontSize ?? this.size * 4, existing?.color ?? this.color);
    });
    // Same reasoning as the sticky-note textarea (see postit-card.ts): a
    // click is two separate events, and sites with a "keep focus on my own
    // input" pattern (ChatGPT/Claude's chat box, for instance) commonly
    // listen for click on document to refocus themselves. Without stopping
    // it here too, clicking into this editor would focus it for an instant
    // and immediately lose focus back to the page underneath.
    div.addEventListener("mousedown", (e) => e.stopPropagation());
    div.addEventListener("click", (e) => e.stopPropagation());
    // Keyboard events bubble out through the shadow boundary by default —
    // without stopping that here, sites with their own global keyboard
    // shortcuts (YouTube's spacebar-to-play/pause is the classic case)
    // still see every keystroke typed into this editor, and since they
    // call preventDefault() on it, the key never actually reaches the
    // contentEditable div at all.
    div.addEventListener("keyup", (ev) => ev.stopPropagation());
    div.addEventListener("keypress", (ev) => ev.stopPropagation());
    div.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.cancelTextEditor();
      }
    });
  }

  private commitText(x: number, y: number, fontSize: number, color: string): void {
    if (!this.textEditor) return;
    const plain = this.textEditor.textContent ?? "";
    const text = joinTextAndCites(plain, this.textCites);
    this.textEditor.remove();
    this.textEditor = null;

    if (plain.trim() || this.textCites.length) {
      const shape: TextShape = {
        id: this.editingTextId ?? crypto.randomUUID(),
        ...(this.textAnchor !== undefined ? { anchor: this.textAnchor } : {}),
        t: "text",
        x,
        y,
        text,
        color,
        fontSize,
      };
      if (this.editingTextId) {
        this.undoRedo.replaceShape(shape.id, shape);
      } else {
        this.undoRedo.pushShape(shape);
      }
    } else if (this.editingTextId) {
      // Edited down to nothing — remove the shape rather than leave an
      // empty one behind.
      this.undoRedo.removeMany(new Set([this.editingTextId]));
    }
    this.editingTextId = null;
    this.textCites = [];
  }

  private cancelTextEditor(): void {
    this.textEditor?.remove();
    this.textEditor = null;
    this.editingTextId = null;
    this.textCites = [];
  }
}
