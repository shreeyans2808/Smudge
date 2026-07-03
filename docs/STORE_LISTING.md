# Chrome Web Store Listing Notes

## Single purpose statement

"Smudge lets users annotate any webpage with sticky notes, quoted
passages, and freehand drawings, and saves those annotations to the user's
account so they reappear on future visits."

## Permission justifications (paste into the Store's permission fields)

- **Host permissions (`https://*/*`, `http://*/*`)**: Required so users can
  create and view sticky notes, quotes, and drawings on any website they
  visit — the extension's entire purpose is annotating arbitrary pages.
- **`identity`**: Used only to authenticate the user via Google Sign-In so
  their annotations can be saved to their account and restored later. No
  other Google scopes (Drive, Calendar, etc.) are requested.
- **`storage`**: Stores only the user's local session token and a small
  offline-retry buffer for annotations that failed to sync. Annotation
  content itself is stored on the developer's backend, not via
  `chrome.storage`.

## Before submitting

1. ~~Replace the placeholder icons~~ — done (`extension/public/icons/`, mascot artwork).
2. Set the real Google OAuth client ID in both `extension/manifest.json`
   (`oauth2.client_id`) and the backend's `GOOGLE_CLIENT_ID` env var.
3. Host `PRIVACY_POLICY.md` at a public URL and link it in the Store
   listing's privacy field and in `extension/src/options/options.html`.
4. Build with the production API base:
   `STICKY_DRAW_API_BASE=https://<your-render-service>.onrender.com npm run build`
5. Zip the `extension/dist/` directory contents (not the folder itself) for
   upload to the Chrome Web Store Developer Dashboard.
6. Smoke-test on a few real, diverse sites (a heavy SPA, a static blog, a news
   site with a strict CSP) before publishing — see the root README's
   "Manual test checklist."
