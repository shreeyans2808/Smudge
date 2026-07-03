// Canvas drawImage() needs a loaded HTMLImageElement, not a data URL string,
// and decoding is async — this caches decoded images by src and notifies a
// callback to trigger a redraw once a not-yet-seen image finishes loading.

const cache = new Map<string, HTMLImageElement>();
const pending = new Set<string>();

export function getCachedImage(src: string): HTMLImageElement | undefined {
  return cache.get(src);
}

export function ensureImageLoaded(src: string, onLoaded: () => void): void {
  if (cache.has(src) || pending.has(src)) return;
  pending.add(src);
  const img = new Image();
  img.onload = () => {
    cache.set(src, img);
    pending.delete(src);
    onLoaded();
  };
  img.onerror = () => {
    pending.delete(src);
  };
  img.src = src;
}

/**
 * Drops any cached/pending image not in `activeSrcs`. A decoded 800px image
 * costs a couple of MB of raw pixel memory — far more than its compressed
 * byte size — so once a shape is deleted or undone away, its bitmap should
 * go with it rather than sitting in this cache for the rest of the page's
 * lifetime. Call after every undo/redo/commit with the current shape set.
 */
export function pruneImageCache(activeSrcs: ReadonlySet<string>): void {
  for (const src of cache.keys()) {
    if (!activeSrcs.has(src)) cache.delete(src);
  }
  for (const src of pending) {
    if (!activeSrcs.has(src)) pending.delete(src);
  }
}
