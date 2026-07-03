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
  | "save";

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
      add("path", { d: "M5 3 L5 18 L9.5 14.5 L12.5 20.5 L15.5 19 L12.5 13 L18.5 13 Z", fill: "currentColor", stroke: "none" });
      break;
    case "pen":
      add("path", { d: "M4 20 L4 16 L15.5 4.5 a2.5 2.5 0 0 1 3.5 3.5 L7 20 Z" });
      break;
    case "eraser":
      add("rect", { x: 5, y: 12, width: 13, height: 7, rx: 1.5, transform: "rotate(-25 11.5 15.5)" });
      add("line", { x1: 9, y1: 3, x2: 19, y2: 13 });
      break;
    case "line":
      add("line", { x1: 4, y1: 20, x2: 20, y2: 4 });
      break;
    case "arrow":
      add("line", { x1: 4, y1: 20, x2: 19, y2: 5 });
      add("path", { d: "M12 5 H19 V12" });
      break;
    case "rect":
      add("rect", { x: 4, y: 6, width: 16, height: 12, rx: 1.5 });
      break;
    case "ellipse":
      add("ellipse", { cx: 12, cy: 12, rx: 8, ry: 6 });
      break;
    case "text":
      add("path", { d: "M5 5 H19 M12 5 V19" });
      break;
    case "laser":
      add("circle", { cx: 12, cy: 12, r: 2.5, fill: "currentColor", stroke: "none" });
      add("circle", { cx: 12, cy: 12, r: 8, "stroke-dasharray": "2 3" });
      break;
    case "image":
      add("rect", { x: 3, y: 4, width: 18, height: 16, rx: 2 });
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
    case "save":
      add("path", { d: "M5 4 H16 L19 7 V20 H5 Z" });
      add("path", { d: "M8 4 V9 H15 V4" });
      add("rect", { x: 8, y: 13, width: 8, height: 7 });
      break;
  }
  return svg;
}
