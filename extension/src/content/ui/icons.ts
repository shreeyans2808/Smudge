// A small hand-built line-icon set, built via SVG DOM APIs (never
// innerHTML/SVG-string parsing, so it's Trusted-Types-CSP safe like the rest
// of the UI) and bundled inline — no emoji, no icon font, no CDN, so it
// renders identically everywhere and stays MV3-compliant (no remote assets).

export type IconName =
  | "select"
  | "pen"
  | "eraser"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "text"
  | "laser"
  | "image"
  | "undo"
  | "redo"
  | "trash"
  | "note"
  | "draw"
  | "highlighter"
  | "close"
  | "minimize"
  | "quote"
  | "save"
  | "cover";

const SVG_NS = "http://www.w3.org/2000/svg";

function shape(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export function createIcon(name: IconName, size = 16): SVGSVGElement {
  const svg = shape("svg", {
    viewBox: "0 0 24 24",
    width: size,
    height: size,
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  }) as SVGSVGElement;
  const add = (tag: string, attrs: Record<string, string | number>) => svg.appendChild(shape(tag, attrs));

  switch (name) {
    case "select":
      // A standard mouse-pointer-with-tail silhouette (the same shape most
      // icon sets use for "select/move") — a recognizable cursor at small
      // sizes, unlike a filled arbitrary blob, and drawn as an outline so
      // it matches every other tool icon's visual language instead of
      // being the one solid-filled shape in the set.
      add("path", { d: "M5 3.5 L5 17.5 L8.8 14.3 L11.3 20 L13.7 18.9 L11.2 13.2 L16.5 13 Z" });
      break;
    case "pen":
      add("path", { d: "M4 20 L4 16 L15.5 4.5 a2.5 2.5 0 0 1 3.5 3.5 L7 20 Z" });
      break;
    case "eraser":
      // A chamfered block at an angle with a divider near the tip — the
      // standard "eraser" icon convention. The previous version's diagonal
      // line crossed the whole shape corner-to-corner, which reads more
      // like a "forbidden" slash than an eraser's worn tip.
      add("path", { d: "M14.5 4 L20 9.5 L11.5 18 H6 L3.5 15.5 Z" });
      add("line", { x1: 9.3, y1: 8.8, x2: 15.2, y2: 14.7 });
      break;
    case "line":
      add("line", { x1: 4, y1: 20, x2: 20, y2: 4 });
      break;
    case "arrow":
      add("line", { x1: 4, y1: 20, x2: 19, y2: 5 });
      add("path", { d: "M12 5 H19 V12" });
      break;
    case "rect":
      add("rect", { x: 4, y: 6, width: 16, height: 12 });
      break;
    case "ellipse":
      add("ellipse", { cx: 12, cy: 12, ry: 6 });
      break;
    case "text":
      add("path", { d: "M5 5 H19 M12 5 V19" });
      break;
    case "laser":
      add("circle", { cx: 12, cy: 12, r: 2.5, fill: "currentColor", stroke: "none" });
      add("circle", { cx: 12, cy: 12, r: 8, "stroke-dasharray": "2 3" });
      break;
    case "image":
      add("rect", { x: 3, y: 4, width: 18, height: 16 });
      add("circle", { cx: 9, cy: 10, r: 1.7 });
      add("path", { d: "M3 17 L9 12 L13 16 L17 12.5 L21 16" });
      break;
    case "undo":
      add("path", { d: "M9 7 L4.5 11.5 L9 16" });
      add("path", { d: "M4.5 11.5 H14 a5.5 5.5 0 0 1 0 11 H10" });
      break;
    case "redo":
      add("path", { d: "M15 7 L19.5 11.5 L15 16" });
      add("path", { d: "M19.5 11.5 H10 a5.5 5.5 0 0 0 0 11 H14" });
      break;
    case "trash":
      add("path", { d: "M4 7 H20" });
      add("path", { d: "M9 7 V4 H15 V7" });
      add("path", { d: "M6.5 7 L7.5 21 H16.5 L17.5 7" });
      break;
    case "note":
      add("path", { d: "M5 4 H19 V16 L15 21 H5 Z" });
      add("path", { d: "M15 21 V16 H19" });
      break;
    case "draw":
      add("path", { d: "M4 20 L4 16 L15.5 4.5 a2.5 2.5 0 0 1 3.5 3.5 L7 20 Z" });
      break;
    case "highlighter":
      add("path", { d: "M6 20 H10 L20 10 L15 5 L5 15 Z" });
      add("path", { d: "M5 15 L10 20" });
      break;
    case "close":
      add("line", { x1: 5, y1: 5, x2: 19, y2: 19 });
      add("line", { x1: 19, y1: 5, x2: 5, y2: 19 });
      break;
    case "minimize":
      add("line", { x1: 5, y1: 12, x2: 19, y2: 12 });
      break;
    case "quote":
      add("path", { d: "M7 7 H11 V11 a4 4 0 0 1 -4 4" });
      add("path", { d: "M14 7 H18 V11 a4 4 0 0 1 -4 4" });
      break;
    case "cover":
      add("rect", { x: 4, y: 6, width: 16, height: 12, fill: "currentColor", "fill-opacity": 0.35 });
      add("line", { x1: 4, y1: 18, x2: 20, y2: 6 });
      break;
    case "save":
      add("path", { d: "M5 4 H16 L19 7 V20 H5 Z" });
      add("path", { d: "M8 4 V9 H15 V4" });
      add("rect", { x: 8, y: 13, width: 8, height: 7 });
      break;
  }
  return svg;
}
