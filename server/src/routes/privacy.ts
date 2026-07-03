import { Router } from "express";
import { PRIVACY_POLICY_MARKDOWN } from "../privacy-content";

// Minimal markdown-to-HTML: this doc only ever uses #/##, **bold**, `code`,
// and "- " lists, so a small regex pass covers it without pulling in a
// markdown dependency for one static legal page.
function renderMarkdown(md: string): string {
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (s: string) =>
    escape(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`(.+?)`/g, "<code>$1</code>");

  const lines = md.split("\n");
  const html: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.startsWith("# ")) {
      closeList();
      html.push(`<h1>${inline(line.slice(2))}</h1>`);
    } else if (line.startsWith("## ")) {
      closeList();
      html.push(`<h2>${inline(line.slice(3))}</h2>`);
    } else if (line.startsWith("- ")) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${inline(line.slice(2))}</li>`);
    } else if (line.startsWith("_") && line.endsWith("_") && line.length > 1) {
      closeList();
      html.push(`<p><em>${inline(line.slice(1, -1))}</em></p>`);
    } else if (line.trim() === "") {
      closeList();
    } else {
      closeList();
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return html.join("\n");
}

export const privacyRouter = Router();

privacyRouter.get("/", (_req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Smudge — Privacy Policy</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 15px/1.6 system-ui, sans-serif; max-width: 680px; margin: 40px auto; padding: 0 20px; color: #222; }
      h1 { font-size: 22px; }
      h2 { font-size: 17px; margin-top: 26px; }
      code { background: #f2f2f2; padding: 1px 5px; border-radius: 4px; }
      ul { padding-left: 20px; }
      li { margin-bottom: 6px; }
    </style>
  </head>
  <body>
    ${renderMarkdown(PRIVACY_POLICY_MARKDOWN)}
  </body>
</html>`);
});
