# Smudge

A Chrome extension (Manifest V3) that adds sticky notes, text quoting, and a
drawing/laser-pointer overlay to any webpage. Annotations are saved to a
Postgres-backed server (not `localStorage`) so they reappear on your next
visit, keyed to your Google account.

```
extension/   Chrome extension (TypeScript, esbuild, no framework)
server/      Express + Postgres backend (deployable to Render's free tier)
docs/        Privacy policy + Chrome Web Store listing notes
```

## 1. Google OAuth setup (do this first)

1. In the [Google Cloud Console](https://console.cloud.google.com/apis/credentials),
   create an OAuth 2.0 Client ID of type **Chrome Extension** (or **Web
   application** if Chrome Extension type isn't available — either works with
   `launchWebAuthFlow`).
2. Add the redirect URI Chrome will use for development: load the unpacked
   extension once (step 2 below) to get its extension ID, then the redirect
   URI is `https://<extension-id>.chromiumapp.org/`.
3. Copy the client ID into:
   - `extension/manifest.json` → `oauth2.client_id`
   - `server/.env` → `GOOGLE_CLIENT_ID` (copy `.env.example` to `.env` first)

## 2. Run the extension locally

```bash
cd extension
npm install
npm run build          # or: npm run watch
```

Then in Chrome: `chrome://extensions` → enable **Developer mode** → **Load
unpacked** → select `extension/dist/`. Note the generated extension ID (used
in the OAuth redirect URI above and the backend's `ALLOWED_EXTENSION_IDS`).

By default the extension talks to `http://localhost:8787` (see step 3). To
point it at a deployed backend:

```bash
STICKY_DRAW_API_BASE=https://your-service.onrender.com npm run build
```

## 3. Run the backend locally

```bash
cd server
npm install
cp .env.example .env   # fill in DATABASE_URL, GOOGLE_CLIENT_ID, JWT_SECRET, ALLOWED_EXTENSION_IDS
npm run build
npm run migrate        # applies server/src/migrate/001_init.sql
npm start
```

Requires a local or remote Postgres instance for `DATABASE_URL` — see the
Render runbook below for a free hosted option.

## 4. Deploy the backend to Render (free tier)

1. Push this repo to GitHub.
2. Render dashboard → **New → Blueprint** → connect the repo. Render reads
   `render.yaml` at the repo root and provisions the Postgres DB and web
   service together in one shot. (Must be at the repo root — Render's
   Blueprint feature won't find it nested inside `server/`.)
   Alternatively, set them up individually: **New → PostgreSQL** → free plan
   → copy the *Internal Database URL*; then **New → Web Service** → connect
   the repo → root directory `server` → build command
   `npm install && npm run build` → start command `npm start` → free plan.
4. Set env vars on the web service: `DATABASE_URL` (from step 2),
   `GOOGLE_CLIENT_ID`, `JWT_SECRET` (random 32+ byte string),
   `ALLOWED_EXTENSION_IDS`, `NODE_ENV=production`.
5. After first deploy, run the migration once — either add a Render one-off
   Job running `node dist/migrate/run.js`, or connect with `psql` using
   Render's connection string and run `server/src/migrate/001_init.sql`.
6. Confirm `GET https://<service>.onrender.com/healthz` returns `ok`.
7. Rebuild the extension with `STICKY_DRAW_API_BASE` pointed at that URL
   (step 2) before distributing it.

**Free-tier note:** Render's free web services spin down after 15 minutes of
inactivity and take ~30-50s to cold-start on the next request. The extension
surfaces "Unsaved"/offline state in the palette rather than failing silently,
but expect a delay on the first save after idle time.

## 5. Manual test checklist

- Load unpacked, sign in with Google (popup → "Sign in with Google").
- Click the floating ✎ launcher (bottom-right) to toggle draw mode; try pen,
  eraser, line, arrow, rect, ellipse, laser, and text+quote.
- Shift-click the launcher to add a sticky note; drag it, quote some page
  text into it, minimize/restore it, delete it.
- Click a cite chip and confirm it scrolls to and flashes the original text.
- Reload the page — notes and drawings should reappear (loaded from the
  server, not `localStorage`).
- Test on a heavy SPA (e.g. a React-driven site), a static site, and a site
  with a strict CSP to check for shadow-DOM/z-index/host-JS conflicts.
- Try "Delete my data" and confirm notes/drawings are gone after re-signing in.

## Scope notes (v1)

Out of scope for this first version (see `ANNOTATION_FEATURES.md` for the
original reference doc this was adapted from): the side whiteboard panel,
image embedding in drawings, and PDF-region-specific citations. Text quoting
uses a text-based "quote selector" (exact text + surrounding context) instead
of the original's paragraph/block IDs, since arbitrary websites don't expose
that structure — see `extension/src/content/quoting/text-quote-selector.ts`.
