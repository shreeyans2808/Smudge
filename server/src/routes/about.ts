import { MASCOT_ICON_BASE64 } from "../about-icon";

// A public landing page for the Chrome Web Store's optional "Homepage URL"
// field — the repo is private, so linking that directly would just show
// visitors a 404/login wall. Served from here (rather than a separate
// static site) so there's nothing extra to host or keep in sync.
//
// A plain render function (registered directly against two paths in
// app.ts, via app.get(["/", "/about"], ...)) rather than a Router mounted
// twice — mounting the same Router instance at both "/" and "/about"
// caused the root path specifically to crash on Vercel's Node runtime.
export function renderAboutPage(): string {
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Smudge — Sticky notes, quotes, and drawing for any webpage</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="Smudge lets you add sticky notes, highlighted quotes, and freehand drawings on top of any webpage or PDF, saved to your account so they reappear on your next visit." />
    <style>
      * { box-sizing: border-box; }
      body { font: 16px/1.6 system-ui, sans-serif; margin: 0; color: #1c1f26; background: #fff; }
      .hero {
        background: linear-gradient(135deg, #4c7ef2, #2f5bc4);
        color: #fff;
        padding: 56px 20px 64px;
        text-align: center;
      }
      .hero img { width: 112px; height: 112px; border-radius: 24px; box-shadow: 0 8px 24px rgba(0,0,0,0.25); }
      .hero h1 { font-size: 34px; margin: 20px 0 8px; }
      .hero p { font-size: 18px; opacity: 0.92; max-width: 560px; margin: 0 auto; }
      main { max-width: 680px; margin: 0 auto; padding: 40px 20px 60px; }
      h2 { font-size: 20px; margin-top: 36px; }
      ul { padding-left: 20px; }
      li { margin-bottom: 8px; }
      .tools { list-style: none; padding: 0; margin: 16px 0 0; }
      .tools li {
        display: flex;
        gap: 14px;
        padding: 12px 0;
        border-bottom: 1px solid #eee;
      }
      .tools li:last-child { border-bottom: none; }
      .tools .tool-name { flex: 0 0 130px; font-weight: 700; color: #1c1f26; }
      .tools .tool-desc { color: #444; }
      .cta {
        display: inline-block;
        margin-top: 26px;
        background: #fff;
        color: #2f5bc4;
        font-weight: 700;
        padding: 12px 26px;
        border-radius: 24px;
        text-decoration: none;
      }
      footer { text-align: center; padding: 30px 20px 50px; color: #666; font-size: 14px; }
      footer a { color: #2f5bc4; }
    </style>
  </head>
  <body>
    <div class="hero">
      <img src="data:image/png;base64,${MASCOT_ICON_BASE64}" alt="Smudge mascot" />
      <h1>Smudge</h1>
      <p>Sticky notes, highlighted quotes, and freehand drawing on top of any webpage or PDF.</p>
      <a class="cta" href="/privacy">Privacy Policy</a>
    </div>
    <main>
      <h2>What it does</h2>
      <p>
        Smudge turns any webpage into a space you can actually mark up. Drop sticky
        notes anywhere on a page. Highlight and quote passages of text, with each
        quote linking back to exactly where it came from. Draw, sketch, type text
        directly onto the page, drop in an image, or point things out with a laser
        pointer, right over the page content.
      </p>

      <h2>How it works</h2>
      <p>
        Nothing runs on a page just from visiting it. Click the Smudge icon in
        Chrome's toolbar and a small panel slides in from the right edge of the
        page with two buttons: Sticky note and Draw. Sticky note drops a new note
        immediately; Draw opens the full tool palette (pen, shapes, text, laser,
        highlight, and more — see below). Click the icon again to hide the panel;
        it stays hidden on a fresh visit until you click it again.
      </p>
      <p>
        Whatever you create is tied to that specific page (its URL, not the whole
        site), so returning to it later — even in a different browser session on a
        different computer, once you're signed in — shows the same notes,
        drawings, and highlights exactly where you left them.
      </p>

      <h2>The tools</h2>
      <ul class="tools">
        <li><span class="tool-name">Sticky note</span><span class="tool-desc">A draggable note anywhere on the page. Type freely, or attach a quote pulled straight from the page's own text.</span></li>
        <li><span class="tool-name">Highlight</span><span class="tool-desc">Select any text on the page to highlight it in a color of your choice — it stays anchored to that exact passage, even if the page's layout changes later.</span></li>
        <li><span class="tool-name">Select / Move</span><span class="tool-desc">Click a shape to select it, drag to move it, or drag on empty space to marquee-select several at once. An inserted image also gets corner handles here to resize it.</span></li>
        <li><span class="tool-name">Pen</span><span class="tool-desc">Freehand drawing in the current color and thickness.</span></li>
        <li><span class="tool-name">Eraser</span><span class="tool-desc">Freehand erasing, same as the pen but removing instead of adding.</span></li>
        <li><span class="tool-name">Line / Arrow</span><span class="tool-desc">Click and drag to draw a straight line, or an arrow with a head pointing at your end point.</span></li>
        <li><span class="tool-name">Rectangle / Ellipse</span><span class="tool-desc">Click and drag to draw a shape outline from corner to corner.</span></li>
        <li><span class="tool-name">Text</span><span class="tool-desc">Click to place an editable text box directly on the page. Click existing text again later to edit it.</span></li>
        <li><span class="tool-name">Laser pointer</span><span class="tool-desc">A temporary glowing trail that follows your cursor and fades out on its own — for pointing something out, not for leaving a permanent mark.</span></li>
        <li><span class="tool-name">Insert image</span><span class="tool-desc">Drop a picture from your computer onto the page, then resize it from its corner handles.</span></li>
      </ul>

      <h2>On regular webpages</h2>
      <p>
        Everything is drawn on an overlay layered on top of the page, not injected
        into the page's own content — safe on sites that constantly re-render
        themselves (React, Vue, and similar frameworks) without wiping out or
        duplicating what you've drawn. On sites that scroll an inner panel instead
        of the whole page — a chat app's message list, for instance — Smudge
        detects that and keeps your notes and drawings moving with the content
        that's actually scrolling, not the page underneath it.
      </p>

      <h2>On PDFs</h2>
      <p>
        PDFs work in one of two ways, depending on which viewer you're using:
      </p>
      <p>
        <strong>Chrome's own PDF viewer</strong> (what you get by default) lets
        Smudge overlay sticky notes and drawings on top like any other page, but
        <strong> quoting and highlighting can't work there</strong> — Chrome seals
        a PDF's actual text inside the viewer in a way no extension is allowed to
        read.
      </p>
      <p>
        <strong>Smudge's own enhanced viewer</strong> renders the PDF as a real,
        interactive page instead of Chrome's sealed embed, with genuinely
        selectable text — so quoting and highlighting work exactly like they do on
        an ordinary website, in addition to notes and drawing. Open it from the
        extension popup's "Open enhanced PDF viewer" button, or turn on "always
        open PDFs in the enhanced viewer" in Smudge's settings to skip that step
        automatically going forward.
      </p>

      <h2>Saved to your account</h2>
      <p>
        Sign in with your Google account and everything you create is saved to
        Smudge's server automatically as you go — a note, a drawing, a highlight —
        each debounced briefly so rapid edits (typing, drawing) don't spam the
        network. If you're signed out, everything still works for that browsing
        session, it's just never sent anywhere and won't be there next time you
        visit.
      </p>

      <h2>Privacy</h2>
      <p>
        Smudge only touches the pages you choose to annotate. It never reads your
        general browsing history, and nothing is stored at all if you're signed
        out. Full details: <a href="/privacy">Privacy Policy</a>.
      </p>
    </main>
    <footer>
      Questions or support: <a href="mailto:claudebachao@gmail.com">claudebachao@gmail.com</a>
    </footer>
  </body>
</html>`;
}
