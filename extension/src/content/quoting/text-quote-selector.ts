// TextQuoteSelector encode/decode + re-anchoring, following the W3C Web
// Annotation TextQuoteSelector model (same idea as Hypothesis / Chrome's
// native #:~:text= fragments): store the exact quoted text plus a small
// amount of surrounding context, then re-find it in the DOM on revisit.
// This works on any page since it needs no author-supplied data attributes.

import type { TextQuoteSelector } from "../../shared/types";

const CONTEXT_LEN = 32;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "IFRAME"]);

type TextNodeSpan = { node: Text; start: number; end: number };
export type TextMap = { fullText: string; spans: TextNodeSpan[] };

function isOurs(node: Node): boolean {
  return !!(node as Element).closest?.("#smudge-host");
}

/**
 * Walks the whole page's text once. Exposed (not just used internally by
 * findRange) so callers re-anchoring many selectors at once — e.g.
 * HighlightManager rendering a page's worth of highlights — can build this
 * a single time instead of once per selector, which otherwise means
 * re-concatenating the entire page's text repeatedly for no reason.
 */
export function buildTextMap(): TextMap {
  const spans: TextNodeSpan[] = [];
  let text = "";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (isOurs(parent)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n: Node | null;
  while ((n = walker.nextNode())) {
    const t = n as Text;
    const value = t.nodeValue ?? "";
    if (!value) continue;
    spans.push({ node: t, start: text.length, end: text.length + value.length });
    text += value;
  }
  return { fullText: text, spans };
}

function offsetToPoint(spans: TextNodeSpan[], offset: number): { node: Text; offset: number } | null {
  for (const span of spans) {
    if (offset >= span.start && offset <= span.end) {
      return { node: span.node, offset: offset - span.start };
    }
  }
  return null;
}

export function encodeSelectionToSelector(range: Range): TextQuoteSelector | null {
  const exact = range.toString();
  if (!exact.trim()) return null;

  const { fullText, spans } = buildTextMap();
  const startPoint = spans.find((s) => s.node === range.startContainer);
  const endPoint = spans.find((s) => s.node === range.endContainer);
  if (!startPoint || !endPoint) {
    // Selection spans nodes we didn't index (e.g. inside our own overlay) — bail.
    return { exact, prefix: "", suffix: "" };
  }
  const startOffset = startPoint.start + range.startOffset;
  const endOffset = endPoint.start + range.endOffset;

  const prefix = fullText.slice(Math.max(0, startOffset - CONTEXT_LEN), startOffset);
  const suffix = fullText.slice(endOffset, endOffset + CONTEXT_LEN);
  return { exact, prefix, suffix };
}

export function encodeCurrentSelection(): TextQuoteSelector | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  return encodeSelectionToSelector(sel.getRangeAt(0));
}

function scoreCandidate(fullText: string, matchStart: number, matchEnd: number, selector: TextQuoteSelector): number {
  const actualPrefix = fullText.slice(Math.max(0, matchStart - CONTEXT_LEN), matchStart);
  const actualSuffix = fullText.slice(matchEnd, matchEnd + CONTEXT_LEN);
  let score = 0;
  const prefixLen = Math.min(actualPrefix.length, selector.prefix.length);
  for (let i = 1; i <= prefixLen; i++) {
    if (actualPrefix.slice(-i) === selector.prefix.slice(-i)) score = i;
    else break;
  }
  let suffixScore = 0;
  const suffixLen = Math.min(actualSuffix.length, selector.suffix.length);
  for (let i = 1; i <= suffixLen; i++) {
    if (actualSuffix.slice(0, i) === selector.suffix.slice(0, i)) suffixScore = i;
    else break;
  }
  return score + suffixScore;
}

/** Re-anchors a selector to a live Range using an already-built text map. */
export function findRangeInMap(selector: TextQuoteSelector, map: TextMap): Range | null {
  if (!selector.exact) return null;
  const { fullText, spans } = map;

  const candidates: { start: number; end: number }[] = [];
  let idx = fullText.indexOf(selector.exact);
  while (idx !== -1) {
    candidates.push({ start: idx, end: idx + selector.exact.length });
    idx = fullText.indexOf(selector.exact, idx + 1);
  }
  if (candidates.length === 0) return null;

  let best = candidates[0]!;
  let bestScore = -1;
  for (const c of candidates) {
    const score = scoreCandidate(fullText, c.start, c.end, selector);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  const startPoint = offsetToPoint(spans, best.start);
  const endPoint = offsetToPoint(spans, best.end);
  if (!startPoint || !endPoint) return null;

  const range = document.createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  return range;
}

/** Re-anchors a saved selector to a live Range in the current DOM, or null if not found. */
export function findRange(selector: TextQuoteSelector): Range | null {
  return findRangeInMap(selector, buildTextMap());
}
