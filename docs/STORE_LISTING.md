# Chrome Web Store Listing Notes

## Single purpose statement

"Smudge lets users annotate any webpage or PDF with sticky notes, drawings,
and highlighted quotes, and saves those annotations to the user's account so
they reappear on future visits."

## Description

Smudge turns any webpage into a space you can actually mark up.

Drop sticky notes anywhere on a page. Highlight and quote passages of text,
with each quote linking back to exactly where it came from. Draw, sketch,
type text directly onto the page, drop in an image, or point things out with
a laser pointer, right over the page content, whether you're reviewing a
document, working through an idea, or just leaving yourself a reminder.

It works on ordinary webpages and on PDFs. PDFs get their own enhanced viewer
with real text selection, so quoting and highlighting work exactly like they
do on a regular website, not just a flattened image you can't interact with.

Sign in with your Google account and everything you create is saved
automatically. Come back to the same page later, on the same computer or a
different one, and your notes, highlights, and drawings are exactly where you
left them.

Smudge only touches the pages you choose to annotate. It never reads your
general browsing history, and nothing is stored at all if you're signed out.

## Permission justifications (paste into the Store's Privacy Practices fields)

**identity justification**

> Smudge uses the identity permission solely to let users sign in with their
> Google account via chrome.identity.getAuthToken(). This sign-in is used
> only to associate a user's sticky notes, highlights, and drawings with
> their account so they can be saved and restored on future visits. We
> request only the openid, email, and profile scopes — no access to Gmail,
> Drive, Calendar, or any other Google service is requested or used.

**storage justification**

> Smudge uses the storage permission to keep a small amount of local state:
> the user's session token after signing in, a UI preference for whether to
> auto-open PDFs in our enhanced viewer, and a short-lived offline-retry
> buffer holding an annotation that failed to save to our server due to a
> network error, so it can be retried instead of lost. The actual content of
> a user's sticky notes, highlights, and drawings is stored on our backend
> server, not in chrome.storage.

**Host permission justification**

> Smudge's entire purpose is letting users add sticky notes, highlighted
> quotes, and freehand drawings on top of any webpage they choose to
> annotate. Since a user may want to do this on any site they visit, the
> extension needs a content script and host permission covering http(s) and
> local file pages so its overlay UI can run wherever the user decides to
> use it. The overlay is inert until the user opens the side toolbar and
> deliberately creates a note, drawing, or highlight — nothing runs in the
> background on pages the user hasn't chosen to interact with.

**Are you using remote code?**

No — everything is bundled into the extension package at build time
(esbuild), nothing is loaded from a remote URL or `eval`'d.

## Data usage disclosure

Check only:
- **Personally identifiable information** — Google account email + an
  internal user ID.
- **Website content** — note text, quoted passages, and drawing data, all
  tied to the pages the user chooses to annotate.

Leave unchecked: health, financial/payment, authentication credentials,
personal communications, location, web history, user activity/analytics.

Certification checkboxes: check all three (matches `PRIVACY_POLICY.md` — no
sale/transfer of data to third parties, no use outside Smudge's single
purpose, no use for creditworthiness/lending).

**Privacy policy URL**: `https://smudge-jet.vercel.app/privacy`

## Before submitting

1. ~~Replace the placeholder icons~~ — done (`extension/public/icons/`, mascot artwork).
2. Set the real Google OAuth client ID in both `extension/manifest.json`
   (`oauth2.client_id`) and the backend's `GOOGLE_CLIENT_ID` env var.
3. ~~Host `PRIVACY_POLICY.md` at a public URL~~ — done, served at
   `https://smudge-jet.vercel.app/privacy` (see `server/src/routes/privacy.ts`).
4. Build with the production API base:
   `STICKY_DRAW_API_BASE=https://smudge-jet.vercel.app npm run build`
5. Zip the `extension/dist/` directory contents (not the folder itself) for
   upload to the Chrome Web Store Developer Dashboard.
6. Smoke-test on a few real, diverse sites (a heavy SPA, a static blog, a news
   site with a strict CSP) before publishing — see the root README's
   "Manual test checklist."
