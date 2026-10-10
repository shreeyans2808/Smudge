import { z } from "zod";

export const MAX_NOTES_BYTES = 256 * 1024;
export const MAX_WHITEBOARD_BYTES = 256 * 1024;
export const MAX_HIGHLIGHTS_BYTES = 256 * 1024;

// Identifies the scrollable page region an item is attached to (see
// extension/src/content/scroll-container.ts); absent on older data.
const anchorSchema = z.string().max(500).optional();

const postItSchema = z.object({
  anchor: anchorSchema,
  id: z.string(),
  x: z.number(),
  y: z.number(),
  text: z.string().max(20_000),
  color: z.string(),
  rotation: z.number(),
  zIndex: z.number(),
  minimized: z.boolean(),
});

export const putNotesSchema = z.object({
  pageKey: z.string().min(1).max(200),
  notes: z.array(postItSchema).max(200),
});

const penShapeSchema = z.object({
  anchor: anchorSchema,
  id: z.string(),
  t: z.enum(["pen", "eraser"]),
  pts: z.array(z.tuple([z.number(), z.number()])).max(5000),
  color: z.string(),
  sz: z.number(),
});

const lineShapeSchema = z.object({
  anchor: anchorSchema,
  id: z.string(),
  t: z.enum(["line", "arrow", "rect", "ellipse"]),
  x1: z.number(),
  y1: z.number(),
  x2: z.number(),
  y2: z.number(),
  color: z.string(),
  sz: z.number(),
});

const textShapeSchema = z.object({
  anchor: anchorSchema,
  id: z.string(),
  t: z.literal("text"),
  x: z.number(),
  y: z.number(),
  text: z.string().max(20_000),
  color: z.string(),
  fontSize: z.number(),
});

const imageShapeSchema = z.object({
  anchor: anchorSchema,
  id: z.string(),
  t: z.literal("image"),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  src: z.string().max(500_000), // data URL; the 256 KB total-payload cap below is the real limit
});

const wbShapeSchema = z.discriminatedUnion("t", [
  penShapeSchema.extend({ t: z.literal("pen") }),
  penShapeSchema.extend({ t: z.literal("eraser") }),
  lineShapeSchema.extend({ t: z.literal("line") }),
  lineShapeSchema.extend({ t: z.literal("arrow") }),
  lineShapeSchema.extend({ t: z.literal("rect") }),
  lineShapeSchema.extend({ t: z.literal("ellipse") }),
  textShapeSchema,
  imageShapeSchema,
]);

export const putWhiteboardSchema = z.object({
  pageKey: z.string().min(1).max(200),
  shapes: z.array(wbShapeSchema).max(500),
});

const textQuoteSelectorSchema = z.object({
  exact: z.string().max(2000),
  prefix: z.string().max(200),
  suffix: z.string().max(200),
});

const highlightSchema = z.object({
  id: z.string(),
  selector: textQuoteSelectorSchema,
  color: z.string(),
});

export const putHighlightsSchema = z.object({
  pageKey: z.string().min(1).max(200),
  highlights: z.array(highlightSchema).max(1000),
});
