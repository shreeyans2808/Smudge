import { getShadowRoot } from "../shadow-root";
import { startDrag } from "../drag";
import { createIcon } from "../ui/icons";
import { attachTooltip } from "../ui/tooltip";
import { COLORS, SIZES } from "../../shared/types";

export type Tool = "select" | "pen" | "eraser" | "line" | "arrow" | "rect" | "ellipse" | "text" | "laser" | "highlight" | "cover";
export type SaveState = "saved" | "saving" | "dirty";

const TOOL_ICONS: Record<Tool, Parameters<typeof createIcon>[0]> = {
  select: "select",
  pen: "pen",
  eraser: "eraser",
  line: "line",
  arrow: "arrow",
  rect: "rect",
  ellipse: "ellipse",
  text: "text",
  laser: "laser",
  highlight: "highlighter",
  cover: "cover",
};

const TOOL_TITLES: Record<Tool, string> = {
  select: "Select / Move",
  pen: "Pen",
  eraser: "Eraser",
  line: "Line",
  arrow: "Arrow",
  rect: "Rectangle",
  ellipse: "Ellipse",
  text: "Text",
  laser: "Laser pointer",
  highlight: "Highlight text",
  cover: "Cover (fading block)",
};

const COLOR_NAMES: Record<string, string> = {
  "#192025": "Black",
  "#1f6f7b": "Teal",
  "#e05252": "Red",
  "#27ae60": "Green",
  "#f39c12": "Orange",
  "#8e44ad": "Purple",
  "#2980b9": "Blue",
  "#ffffff": "White",
};

const SIZE_LABELS: Record<number, string> = {
  2: "Thin",
  4: "Medium",
  8: "Thick",
  14: "Extra thick",
};

const COVER_DURATIONS: Array<{ label: string; ms: number; title: string }> = [
  { label: "2s", ms: 2000, title: "Fade after 2 seconds" },
  { label: "10s", ms: 10000, title: "Fade after 10 seconds" },
  { label: "1m", ms: 60000, title: "Fade after 1 minute" },
  { label: "Stay", ms: 0, title: "Stay until I close drawing" },
];

export type PaletteCallbacks = {
  onCoverDurationChange: (ms: number) => void;
  onToolChange: (tool: Tool) => void;
  onColorChange: (color: string) => void;
  onSizeChange: (size: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onClose: () => void;
  onInsertImage: () => void;
  onSave: () => void;
};

function iconButton(iconName: Parameters<typeof createIcon>[0], title: string, className = "sd-tool-btn"): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.className = className;
  attachTooltip(btn, title);
  btn.appendChild(createIcon(iconName, 15));
  return btn;
}

export class Palette {
  private el: HTMLElement;
  private tool: Tool = "select";
  private color: string = COLORS[0]!;
  private size: number = SIZES[1]!;
  private savePill!: HTMLElement;
  private toolButtons = new Map<Tool, HTMLButtonElement>();
  private colorSwatches = new Map<string, HTMLElement>();
  private coverRow!: HTMLElement;
  private coverButtons = new Map<number, HTMLElement>();
  private sizeButtons = new Map<number, HTMLElement>();

  constructor(private cb: PaletteCallbacks) {
    this.el = document.createElement("div");
    this.el.className = "sd-palette";
    this.el.style.top = "70px";
    this.el.style.left = `${window.innerWidth - 250}px`;
    this.el.addEventListener("mousedown", (e) => e.stopPropagation());
    this.build();
    getShadowRoot().appendChild(this.el);
  }

  private build(): void {
    const header = document.createElement("div");
    header.className = "sd-palette-header";
    const title = document.createElement("span");
    title.textContent = "Draw";
    header.appendChild(title);
    header.addEventListener("mousedown", (e) => {
      const rect = this.el.getBoundingClientRect();
      startDrag(e, {
        originX: rect.left,
        originY: rect.top,
        onMove: (dx, dy) => {
          this.el.style.left = `${rect.left + dx}px`;
          this.el.style.top = `${rect.top + dy}px`;
        },
        onEnd: (x, y) => {
          this.el.style.left = `${x}px`;
          this.el.style.top = `${y}px`;
        },
      });
    });
    const spacer = document.createElement("div");
    spacer.className = "spacer";
    header.appendChild(spacer);
    const closeBtn = iconButton("close", "Close", "sd-icon-btn sd-header-btn");
    closeBtn.addEventListener("click", () => this.cb.onClose());
    header.appendChild(closeBtn);
    this.el.appendChild(header);

    const toolRow = document.createElement("div");
    toolRow.className = "sd-palette-row";
    for (const tool of Object.keys(TOOL_ICONS) as Tool[]) {
      const btn = iconButton(TOOL_ICONS[tool], TOOL_TITLES[tool]);
      btn.addEventListener("click", () => this.setTool(tool));
      toolRow.appendChild(btn);
      this.toolButtons.set(tool, btn);
    }
    const imageBtn = iconButton("image", "Insert image");
    imageBtn.addEventListener("click", () => this.cb.onInsertImage());
    toolRow.appendChild(imageBtn);
    this.el.appendChild(toolRow);

    const colorRow = document.createElement("div");
    colorRow.className = "sd-palette-row";
    for (const color of COLORS) {
      const swatch = document.createElement("div");
      swatch.className = "sd-color-swatch";
      swatch.style.background = color;
      swatch.style.outline = color === "#ffffff" ? "1px solid #ccc" : "none";
      attachTooltip(swatch, COLOR_NAMES[color] ?? color);
      swatch.addEventListener("click", () => this.setColor(color));
      colorRow.appendChild(swatch);
      this.colorSwatches.set(color, swatch);
    }
    const custom = document.createElement("input");
    custom.type = "color";
    custom.className = "sd-color-custom";
    custom.value = "#ff00aa";
    attachTooltip(custom, "Custom colour");
    custom.addEventListener("input", () => this.setColor(custom.value));
    colorRow.appendChild(custom);
    this.el.appendChild(colorRow);

    this.coverRow = document.createElement("div");
    this.coverRow.className = "sd-palette-row";
    this.coverRow.style.display = "none";
    for (const d of COVER_DURATIONS) {
      const btn = document.createElement("button");
      btn.className = "sd-cover-btn";
      btn.textContent = d.label;
      attachTooltip(btn, d.title);
      btn.addEventListener("click", () => this.setCoverDuration(d.ms));
      this.coverRow.appendChild(btn);
      this.coverButtons.set(d.ms, btn);
    }
    this.el.appendChild(this.coverRow);

    const sizeRow = document.createElement("div");
    sizeRow.className = "sd-palette-row";
    for (const size of SIZES) {
      const btn = document.createElement("button");
      btn.className = "sd-size-btn";
      attachTooltip(btn, `${SIZE_LABELS[size] ?? "Size"} (${size}px)`);
      const dot = document.createElement("div");
      dot.className = "sd-size-dot";
      const d = Math.min(size, 16);
      dot.style.width = `${d}px`;
      dot.style.height = `${d}px`;
      btn.appendChild(dot);
      btn.addEventListener("click", () => this.setSize(size));
      sizeRow.appendChild(btn);
      this.sizeButtons.set(size, btn);
    }
    this.el.appendChild(sizeRow);

    const actionRow = document.createElement("div");
    actionRow.className = "sd-palette-row";
    const undoBtn = iconButton("undo", "Undo");
    undoBtn.addEventListener("click", () => this.cb.onUndo());
    actionRow.appendChild(undoBtn);

    const redoBtn = iconButton("redo", "Redo");
    redoBtn.addEventListener("click", () => this.cb.onRedo());
    actionRow.appendChild(redoBtn);

    const clearBtn = iconButton("trash", "Clear all");
    clearBtn.addEventListener("click", () => {
      if (confirm("Clear all drawings on this page?")) this.cb.onClear();
    });
    actionRow.appendChild(clearBtn);

    // Drawing isn't autosaved — see save-queue.ts's autoFlush flag — so this
    // is the only thing that actually sends it anywhere. The pill next to it
    // still reflects real state (dirty until you click this, then saving,
    // then saved) so it's always clear whether there's unsaved work.
    const saveBtn = iconButton("save", "Save drawing");
    saveBtn.addEventListener("click", () => this.cb.onSave());
    actionRow.appendChild(saveBtn);

    this.savePill = document.createElement("span");
    this.savePill.className = "sd-save-pill saved";
    this.savePill.textContent = "Saved";
    actionRow.appendChild(this.savePill);

    this.el.appendChild(actionRow);

    this.setTool(this.tool);
    this.setColor(this.color);
    this.setSize(this.size);
    this.setCoverDuration(COVER_DURATIONS[1]!.ms);
  }

  private setCoverDuration(ms: number): void {
    for (const [d, el] of this.coverButtons) el.classList.toggle("active", d === ms);
    this.cb.onCoverDurationChange(ms);
  }

  private setTool(tool: Tool): void {
    this.tool = tool;
    for (const [t, btn] of this.toolButtons) btn.classList.toggle("active", t === tool);
    this.coverRow.style.display = tool === "cover" ? "flex" : "none";
    this.cb.onToolChange(tool);
  }

  /** Called externally after inserting an image, so the palette reflects the auto-switch to Select. */
  setToolExternally(tool: Tool): void {
    this.tool = tool;
    for (const [t, btn] of this.toolButtons) btn.classList.toggle("active", t === tool);
  }

  private setColor(color: string): void {
    this.color = color;
    for (const [c, el] of this.colorSwatches) el.classList.toggle("active", c === color);
    this.cb.onColorChange(color);
  }

  private setSize(size: number): void {
    this.size = size;
    for (const [s, el] of this.sizeButtons) el.classList.toggle("active", s === size);
    this.cb.onSizeChange(size);
  }

  setSaveState(state: SaveState): void {
    this.savePill.className = `sd-save-pill ${state}`;
    this.savePill.textContent = state === "saved" ? "Saved" : state === "saving" ? "Saving…" : "Unsaved";
  }

  destroy(): void {
    this.el.remove();
  }
}
