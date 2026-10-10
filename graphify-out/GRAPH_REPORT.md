# Graph Report - Sticky-Draw-Extension  (2026-10-09)

## Corpus Check
- 68 files · ~104,085 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 5, .css 2, .example 1)

## Summary
- 547 nodes · 1162 edges · 17 communities (16 shown, 1 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 58 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ffaa0de0`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- whiteboard-overlay.ts
- getShadowRoot
- app.ts
- types.ts
- sticky-notes.ts
- bootstrap.ts
- server/package.json
- extension/package.json
- manifest.json
- CiteRef
- Palette
- compilerOptions
- compilerOptions
- Smudge — Privacy Policy
- Smudge
- Chrome Web Store Listing Notes
- vercel.json

## God Nodes (most connected - your core abstractions)
1. `WhiteboardOverlay` - 49 edges
2. `runBootstrap()` - 25 edges
3. `getShadowRoot()` - 22 edges
4. `PostItManager` - 16 edges
5. `UndoRedoStack` - 15 edges
6. `WBData` - 13 edges
7. `compilerOptions` - 13 edges
8. `getPagePos()` - 12 edges
9. `Palette` - 12 edges
10. `3. Overlay Drawing / Whiteboard` - 12 edges

## Surprising Connections (you probably didn't know these)
- `2.7 Minimizing` --references--> `startDrag()`  [INFERRED]
  ANNOTATION_FEATURES.md → extension/src/content/drag.ts
- `2.3 Cite Pick Flow` --references--> `startCitePick()`  [INFERRED]
  ANNOTATION_FEATURES.md → extension/src/content/quoting/cite-pick.ts
- `1. Shared Concept: Cite References` --references--> `parseNoteContent()`  [INFERRED]
  ANNOTATION_FEATURES.md → extension/src/content/quoting/cite.ts
- `2.4 Cite Tokens in Note Text` --references--> `CiteRef`  [INFERRED]
  ANNOTATION_FEATURES.md → extension/src/shared/types.ts
- `3.5 Image Addition` --references--> `ImageShape`  [INFERRED]
  ANNOTATION_FEATURES.md → extension/src/shared/types.ts

## Import Cycles
- None detected.

## Communities (17 total, 1 thin omitted)

### Community 0 - "whiteboard-overlay.ts"
Cohesion: 0.05
Nodes (53): 3.10 Persistence & Save, 3.11 BlogOverlayWhiteboard Wrapper, 3.1 Functional Overview, 3.2 Architecture: Two-Canvas Design, 3.3 Shape Data Model, 3.4 Drawing Tools, 3.5 Image Addition, 3.6 Undo / Redo / Clear (+45 more)

### Community 1 - "getShadowRoot"
Cohesion: 0.06
Nodes (43): COLOR_NAMES, iconButton(), PaletteCallbacks, SaveState, SIZE_LABELS, Tool, TOOL_ICONS, TOOL_TITLES (+35 more)

### Community 2 - "app.ts"
Cohesion: 0.06
Nodes (41): cors, express, google-auth-library, MASCOT_ICON_BASE64, app, pool, asyncHandler(), client (+33 more)

### Community 3 - "types.ts"
Cohesion: 0.07
Nodes (37): apiRequest(), deleteMyData(), getAuthState(), getGoogleAccessToken(), signIn(), signOut(), bootstrapStickyDraw(), isPdfDocument() (+29 more)

### Community 4 - "sticky-notes.ts"
Cohesion: 0.11
Nodes (25): DragOptions, startDrag(), CITE_RE, fromBase64(), joinTextAndCites(), makeCiteToken(), parseNoteContent(), toBase64() (+17 more)

### Community 5 - "bootstrap.ts"
Cohesion: 0.12
Nodes (25): getAuthState(), onAuthStateChange(), PendingAction, pendingActions, runBootstrap(), runBootstrapOnce(), canonicalUrl(), getPageKey() (+17 more)

### Community 6 - "server/package.json"
Cohesion: 0.06
Nodes (35): jsonwebtoken, pg, ts-node-dev, @types/cors, @types/express, @types/jsonwebtoken, @types/node, @types/pg (+27 more)

### Community 7 - "extension/package.json"
Cohesion: 0.08
Nodes (21): buildOptions, entryPoints, watch, dependencies, pdfjs-dist, description, devDependencies, esbuild (+13 more)

### Community 8 - "manifest.json"
Cohesion: 0.08
Nodes (25): action, default_icon, default_popup, background, service_worker, type, content_scripts, content_security_policy (+17 more)

### Community 9 - "CiteRef"
Cohesion: 0.10
Nodes (20): 1. Shared Concept: Cite References, 2.1 Functional Overview, 2.2 Data Model & Persistence, 2.3 Cite Pick Flow, 2.4 Cite Tokens in Note Text, 2.5 Clicking a Cite — Scroll & Flash, 2.6 Dragging & Z-Order, 2.7 Minimizing (+12 more)

### Community 10 - "Palette"
Cohesion: 0.13
Nodes (3): LaserPoint, LaserPointer, Palette

### Community 11 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, lib, module, moduleResolution, noEmit, noUnusedLocals (+6 more)

### Community 12 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, resolveJsonModule, rootDir (+4 more)

### Community 13 - "Smudge — Privacy Policy"
Cohesion: 0.25
Nodes (7): Contact, How we use it, Permissions, Smudge — Privacy Policy, What we collect, Where it's stored, Your controls

### Community 14 - "Smudge"
Cohesion: 0.25
Nodes (7): 1. Google OAuth setup (do this first), 2. Run the extension locally, 3. Run the backend locally, 4. Deploy, 5. Manual test checklist, Scope notes (v1), Smudge

### Community 15 - "Chrome Web Store Listing Notes"
Cohesion: 0.29
Nodes (6): Before submitting, Chrome Web Store Listing Notes, Data usage disclosure, Description, Permission justifications (paste into the Store's Privacy Practices fields), Single purpose statement

## Knowledge Gaps
- **9 isolated node(s):** `@types/chrome`, `typescript`, `typescript`, `ts-node-dev`, `@types/express` (+4 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 196 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `WhiteboardOverlay` connect `whiteboard-overlay.ts` to `getShadowRoot`, `Palette`, `bootstrap.ts`, `CiteRef`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `runBootstrap()` (e.g. with `.add()` and `.loadInitial()`) actually correct?**
  _`runBootstrap()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **What connects `@types/chrome`, `typescript`, `typescript` to the rest of the system?**
  _9 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `whiteboard-overlay.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.051287128712871284 - nodes in this community are weakly interconnected._
- **Why does `pdfjs-dist` connect `extension/package.json` to `types.ts`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Should `getShadowRoot` be split into smaller, more focused modules?**
  _Cohesion score 0.06180733162830349 - nodes in this community are weakly interconnected._
- **Why does `CiteRef` connect `CiteRef` to `whiteboard-overlay.ts`, `getShadowRoot`, `types.ts`, `sticky-notes.ts`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._