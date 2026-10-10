// End-to-end tests: loads the real built extension into Chromium against a
// mock backend. Run with `npm test` (builds first). Set CHROME_PATH to use a
// specific Chrome/Chromium binary.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const PORT = 8788;
const ORIGIN = `http://localhost:${PORT}`;
const EXT_DIR = path.resolve("tests/.build");

// ---------- mock backend ----------
let validToken, tokenCounter, store, seed, puts;
function resetServer() {
  validToken = "tok1";
  tokenCounter = 1;
  store = { notes: new Map(), whiteboard: new Map(), highlights: new Map() };
  seed = { notes: [], whiteboard: [], highlights: [] };
  puts = [];
}
const PAGE = `<!doctype html><html><body style="margin:0"><h1>Test page</h1><p id="para">Some selectable <a id="lnk" href="#clicked">link text</a> for highlighting.</p><div style="height:3000px"></div></body></html>`;

// A chat-app-like layout: window never scrolls; a sidebar and a main pane
// scroll independently (the ChatGPT / Gemini situation).
const APP = `<!doctype html><html><body style="margin:0;overflow:hidden;height:100vh">
<div id="side" style="position:fixed;left:0;top:0;width:200px;height:100vh;overflow-y:auto;background:#eee"><div style="height:3000px">sidebar</div></div>
<div id="chat" style="position:fixed;left:200px;top:0;right:0;height:100vh;overflow-y:auto"><div style="height:4000px;padding:20px">chat pane</div></div>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, ORIGIN);
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url.pathname === "/app.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(APP);
    }
    if (url.pathname === "/page.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(PAGE);
    }
    if (url.pathname === "/api/auth/google" && req.method === "POST") {
      validToken = `tok${++tokenCounter}`;
      return json(200, { token: validToken, userId: "u1", email: "t@example.com" });
    }
    if (req.headers.authorization !== `Bearer ${validToken}`) return json(401, { error: "Invalid or expired session" });
    if (url.pathname === "/api/account" && req.method === "DELETE") {
      store = { notes: new Map(), whiteboard: new Map(), highlights: new Map() };
      seed = { notes: [], whiteboard: [], highlights: [] };
      validToken = "dead"; // server drops the user, old session is now invalid
      return json(200, { ok: true });
    }
    const kind = { "/api/notes": "notes", "/api/whiteboard": "whiteboard", "/api/highlights": "highlights" }[url.pathname];
    const field = { notes: "notes", whiteboard: "shapes", highlights: "highlights" }[kind];
    if (!kind) return json(404, {});
    if (req.method === "GET") {
      const key = url.searchParams.get("pageKey");
      return json(200, { [field]: store[kind].get(key) ?? seed[kind] });
    }
    if (req.method === "PUT") {
      const data = JSON.parse(body);
      store[kind].set(data.pageKey, data[field]);
      puts.push({ kind, at: Date.now(), data: data[field] });
      return json(200, { ok: true });
    }
    json(405, {});
  });
});

// ---------- browser ----------
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = path.join(os.homedir(), "Library/Caches/ms-playwright");
  if (existsSync(root)) {
    for (const d of readdirSync(root).filter((n) => n.startsWith("chromium-")).sort().reverse()) {
      const p = path.join(root, d, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
      if (existsSync(p)) return p;
    }
  }
  return undefined; // fall back to playwright's own download
}

let ctx, sw, extId;

before(async () => {
  execFileSync("node", ["build.mjs"], {
    env: { ...process.env, STICKY_DRAW_API_BASE: ORIGIN, STICKY_DRAW_OUTDIR: EXT_DIR },
    stdio: "ignore",
  });
  resetServer();
  await new Promise((r) => server.listen(PORT, r));
  ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(os.tmpdir(), "smudge-e2e-")), {
    executablePath: findChrome(),
    headless: false,
    args: [`--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`, "--headless=new"],
    viewport: { width: 1280, height: 800 },
  });
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  extId = new URL(sw.url()).host;
});

after(async () => {
  await ctx?.close();
  server.close();
});

beforeEach(async () => {
  resetServer();
  await sw.evaluate(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set({ authState: { token: "tok1", userId: "u1", email: "t@example.com" } });
    // No real Google account in CI: stub the token Chrome would hand out.
    chrome.identity.getAuthToken = async () => ({ token: "google-token" });
  });
  for (const p of ctx.pages()) await p.close();
});

async function openPage() {
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/page.html`);
  return page;
}

async function toggleToolbar() {
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://localhost:8788/*" });
    await chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_SIDE_TOOLBAR" });
  });
}

async function openDrawMode(page) {
  await toggleToolbar();
  await page.locator(".sd-side-btn").nth(1).click();
  await page.locator(".sd-palette").waitFor();
}

async function pickTool(page, index) {
  await page.locator(".sd-palette .sd-tool-btn").nth(index).click();
}
const TOOL = { select: 0, pen: 1, highlight: 9, cover: 10 };

async function drag(page, x1, y1, x2, y2) {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 });
  await page.mouse.move(x2, y2, { steps: 4 });
  await page.mouse.up();
}

const waitFor = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("waitFor timed out");
};

// ---------- tests ----------

test("saved notes and drawings render on load without clicking the icon", async () => {
  seed.notes = [{ id: "n1", x: 100, y: 120, text: "restored note", color: "#fef9f3", rotation: 0, zIndex: 1, minimized: false }];
  seed.whiteboard = [{ id: "s1", t: "rect", x1: 300, y1: 300, x2: 500, y2: 450, color: "#e05252", sz: 8 }];
  const page = await openPage();
  await page.locator(".postit-card").waitFor({ timeout: 5000 });
  assert.match(await page.locator(".postit-card textarea").inputValue(), /restored note/);
  const painted = await waitFor(() =>
    page.evaluate(() => {
      const c = document.querySelector("#smudge-host").shadowRoot.querySelector(".sd-shapes-canvas");
      const d = c.getContext("2d").getImageData(300, 300, 200, 150).data;
      return d.some((v, i) => i % 4 === 3 && v > 0);
    }),
  );
  assert.ok(painted, "stored drawing is painted on the canvas");
});

test("nothing is shown for a signed-out user and nothing is fetched", async () => {
  await sw.evaluate(() => chrome.storage.local.remove("authState"));
  seed.notes = [{ id: "n1", x: 1, y: 1, text: "x", color: "#fef9f3", rotation: 0, zIndex: 1, minimized: false }];
  const page = await openPage();
  await page.waitForTimeout(800);
  assert.equal(await page.locator(".postit-card").count(), 0);
  assert.equal(await page.locator("#smudge-host").count(), 0);
});

test("sticky note: add, type, autosave, survives reload and tab switch", async () => {
  const page = await openPage();
  await toggleToolbar();
  await page.locator(".sd-side-btn").first().click();
  const ta = page.locator(".postit-card textarea");
  await ta.waitFor();
  await ta.fill("hello world");
  await waitFor(() => puts.find((p) => p.kind === "notes" && JSON.stringify(p.data).includes("hello world")));

  const other = await ctx.newPage();
  await other.goto("about:blank");
  await other.bringToFront();
  await page.bringToFront();
  assert.equal(await page.locator(".postit-card").count(), 1);

  await page.reload();
  await page.locator(".postit-card").waitFor({ timeout: 5000 });
  assert.match(await page.locator(".postit-card textarea").inputValue(), /hello world/);
});

test("drawings autosave without clicking Save and persist across reload", async () => {
  const page = await openPage();
  await openDrawMode(page);
  await pickTool(page, TOOL.pen);
  await drag(page, 200, 200, 420, 320);
  const put = await waitFor(() => puts.find((p) => p.kind === "whiteboard"), 5000);
  assert.equal(put.data[0].t, "pen");

  await page.reload();
  const painted = await waitFor(() =>
    page.evaluate(() => {
      const c = document.querySelector("#smudge-host")?.shadowRoot.querySelector(".sd-shapes-canvas");
      if (!c) return false;
      return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
    }),
  );
  assert.ok(painted);
});

test("cover tool: button, duration options, translucent block that fades (2s)", async () => {
  const page = await openPage();
  await openDrawMode(page);
  const coverBtn = page.locator(".sd-palette .sd-tool-btn").nth(TOOL.cover);
  await coverBtn.waitFor();
  assert.equal(await page.locator(".sd-cover-btn").first().isVisible(), false, "timers hidden until cover selected");
  await coverBtn.click();
  const labels = await page.locator(".sd-cover-btn").allTextContents();
  assert.deepEqual(labels, ["2s", "10s", "1m", "Stay"]);
  await page.locator(".sd-cover-btn", { hasText: "2s" }).click();

  await drag(page, 150, 150, 450, 300);
  const cover = page.locator(".sd-cover");
  assert.equal(await cover.count(), 1);
  const box = await cover.boundingBox();
  assert.ok(Math.abs(box.width - 300) < 2 && Math.abs(box.height - 150) < 2, `size ${box.width}x${box.height}`);
  assert.match(await cover.evaluate((e) => getComputedStyle(e).backgroundColor), /rgba\(.*, 0\.45\)/);
  await waitFor(async () => (await page.locator(".sd-cover").count()) === 0, 4000);
});

test("cover tool: custom colour, 10s stays beyond 2s, Stay lasts until draw mode closes", async () => {
  const page = await openPage();
  await openDrawMode(page);
  await pickTool(page, TOOL.cover);
  await page.locator(".sd-color-custom").evaluate((el) => {
    el.value = "#00ff00";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator(".sd-cover-btn", { hasText: "10s" }).click();
  await drag(page, 100, 100, 250, 200);
  assert.match(await page.locator(".sd-cover").evaluate((e) => getComputedStyle(e).backgroundColor), /rgba\(0, 255, 0, 0\.45\)/);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(".sd-cover").count(), 1, "still there after 2.5s");

  await page.locator(".sd-cover-btn", { hasText: "Stay" }).click();
  await drag(page, 300, 300, 420, 380);
  assert.equal(await page.locator(".sd-cover").count(), 2);
  await page.locator(".sd-palette .sd-header-btn").click(); // close draw mode
  assert.equal(await page.locator(".sd-cover").count(), 0);
});

test("cover tool: a tiny click doesn't leave an empty block", async () => {
  const page = await openPage();
  await openDrawMode(page);
  await pickTool(page, TOOL.cover);
  await page.mouse.click(300, 300);
  assert.equal(await page.locator(".sd-cover").count(), 0);
});

test("no rounded corners anywhere in the injected UI", async () => {
  const page = await openPage();
  await toggleToolbar();
  await page.locator(".sd-side-btn").first().click(); // note
  await page.locator(".sd-side-btn").nth(1).click(); // palette
  await page.locator(".sd-palette").waitFor();
  await pickTool(page, TOOL.cover);
  const rounded = await page.evaluate(() => {
    const root = document.querySelector("#smudge-host").shadowRoot;
    return [...root.querySelectorAll("*")]
      .filter((el) => getComputedStyle(el).borderRadius.split(" ").some((v) => parseFloat(v) > 0))
      .map((el) => `${el.tagName}.${el.className?.baseVal ?? el.className}`);
  });
  assert.deepEqual(rounded, []);
});

test("no rounded corners in popup and options pages", async () => {
  for (const file of ["popup/popup.html", "options/options.html"]) {
    const page = await ctx.newPage();
    await page.goto(`chrome-extension://${extId}/${file}`);
    const rounded = await page.evaluate(() =>
      [...document.querySelectorAll("*")].filter((el) => parseFloat(getComputedStyle(el).borderRadius) > 0).map((e) => e.tagName),
    );
    assert.deepEqual(rounded, [], file);
    await page.close();
  }
});

test("delete my data keeps you signed in with a fresh session", async () => {
  const page = await openPage();
  await toggleToolbar();
  await page.locator(".sd-side-btn").first().click();
  await page.locator(".postit-card textarea").fill("to be deleted");
  await waitFor(() => puts.find((p) => p.kind === "notes"));

  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  popup.on("dialog", (d) => d.accept());
  await popup.locator("#delete-data").click();
  await popup.locator("#signout").waitFor({ state: "visible" });
  assert.equal(await popup.locator("#signin").isVisible(), false);
  const state = await sw.evaluate(async () => (await chrome.storage.local.get("authState")).authState);
  assert.ok(state && state.token !== "tok1", "new session token issued");
  assert.equal(store.notes.size, 0, "server data wiped");

  // and the new session actually works
  const r = await sw.evaluate(async (t) => (await fetch("http://localhost:8788/api/notes?pageKey=x", { headers: { Authorization: `Bearer ${t}` } })).status, state.token);
  assert.equal(r, 200);
});

test("delete my data falls back to signed-out if Google can't re-issue a token", async () => {
  await sw.evaluate(() => {
    chrome.identity.getAuthToken = async () => {
      throw new Error("no cached token");
    };
  });
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  popup.on("dialog", (d) => d.accept());
  await popup.locator("#delete-data").click();
  await popup.locator("#signin").waitFor({ state: "visible" });
});

test("sign-in flow stores a session via the backend", async () => {
  await sw.evaluate(() => chrome.storage.local.remove("authState"));
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  await popup.locator("#signin").click();
  await popup.locator("#signout").waitFor({ state: "visible" });
  assert.match(await popup.locator("#status").textContent(), /t@example\.com/);
});

test("expired session shows the banner on the page", async () => {
  const page = await openPage();
  await toggleToolbar();
  await page.waitForTimeout(800); // let bootstrap finish wiring its auth listener
  await sw.evaluate(() => chrome.storage.local.remove("authState"));
  await page.locator(".sd-session-banner").waitFor({ timeout: 4000 });
});

async function highlightParagraph(page) {
  await pickTool(page, TOOL.highlight);
  await page.locator("#para").click({ clickCount: 3, position: { x: 8, y: 8 } });
  await page.locator(".sd-highlight-popup .sd-color-swatch").first().click();
}

test("highlights never block clicks on links underneath", async () => {
  const page = await openPage();
  await openDrawMode(page);
  await highlightParagraph(page);
  await waitFor(async () => (await page.locator(".sd-highlight").count()) > 0);
  assert.equal(await page.locator(".sd-highlight").first().evaluate((e) => getComputedStyle(e).pointerEvents), "none");
  await page.locator("#lnk").click();
  assert.match(page.url(), /#clicked$/);
  assert.ok(await page.locator(".sd-highlight").count() > 0, "clicking didn't remove the highlight");
});

test("re-highlighting highlighted text removes the highlight", async () => {
  const page = await openPage();
  await openDrawMode(page);
  await highlightParagraph(page);
  await waitFor(async () => (await page.locator(".sd-highlight").count()) > 0);
  await highlightParagraph(page);
  await waitFor(async () => (await page.locator(".sd-highlight").count()) === 0);
  await waitFor(() => puts.filter((p) => p.kind === "highlights").at(-1)?.data.length === 0);
});

test("tooltips don't get stuck after their target disappears", async () => {
  const page = await openPage();
  await openDrawMode(page);
  await pickTool(page, TOOL.highlight);
  await page.locator("#para").click({ clickCount: 3, position: { x: 8, y: 8 } });
  const swatch = page.locator(".sd-highlight-popup .sd-color-swatch").first();
  await swatch.hover();
  await page.locator(".sd-tooltip").waitFor();
  await swatch.click();
  await waitFor(async () => (await page.locator(".sd-tooltip").count()) === 0, 1500);

  // palette: hover a tool, then close the palette while hovering
  await page.locator(".sd-palette .sd-tool-btn").nth(2).hover();
  await page.locator(".sd-tooltip").waitFor();
  await page.mouse.move(600, 600);
  await waitFor(async () => (await page.locator(".sd-tooltip").count()) === 0, 1500);
});

// ---------- independently scrolling regions ----------

async function openApp() {
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/app.html`);
  return page;
}
const scrollRegion = async (page, id, top) => {
  await page.evaluate(([i, t]) => (document.getElementById(i).scrollTop = t), [id, top]);
  await page.waitForTimeout(150);
};
const alphaIn = (page, x, y, w, h) =>
  page.evaluate(
    ([x, y, w, h]) => {
      const c = document.querySelector("#smudge-host").shadowRoot.querySelector(".sd-shapes-canvas");
      const d = c.getContext("2d").getImageData(x, y, w, h).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    },
    [x, y, w, h],
  );
const noteTop = async (page) => (await page.locator(".postit-card").boundingBox()).y;

test("regions: a sticky note scrolls with its own region only", async () => {
  const page = await openApp();
  await toggleToolbar();
  await page.locator(".sd-side-btn").first().click();
  await page.locator(".postit-card").waitFor();
  await page.waitForTimeout(500); // let the pop-in animation settle
  const y0 = await noteTop(page);
  await scrollRegion(page, "side", 400);
  assert.ok(Math.abs((await noteTop(page)) - y0) < 2, "scrolling the sidebar doesn't move a chat note");
  await scrollRegion(page, "chat", 100);
  assert.ok(Math.abs((await noteTop(page)) - (y0 - 100)) < 3, "scrolling the chat moves it with the chat");
  await scrollRegion(page, "chat", 3000);
  assert.equal(await page.locator(".postit-card").evaluate((e) => getComputedStyle(e).visibility), "hidden", "hidden once scrolled out of its region");
  await scrollRegion(page, "chat", 0);
  assert.equal(await page.locator(".postit-card").evaluate((e) => getComputedStyle(e).visibility), "visible");
});

test("regions: drawings scroll with the region they were drawn in", async () => {
  const page = await openApp();
  await openDrawMode(page);
  await pickTool(page, TOOL.pen);
  await drag(page, 500, 300, 700, 300); // in the chat pane
  await drag(page, 40, 300, 160, 300); // in the sidebar
  await waitFor(async () => (await alphaIn(page, 500, 295, 200, 10)) > 0 && (await alphaIn(page, 40, 295, 120, 10)) > 0);

  await scrollRegion(page, "chat", 100);
  assert.equal(await alphaIn(page, 500, 295, 200, 10), 0, "chat stroke left its old spot");
  assert.ok((await alphaIn(page, 500, 195, 200, 10)) > 0, "chat stroke moved up with the chat");
  assert.ok((await alphaIn(page, 40, 295, 120, 10)) > 0, "sidebar stroke stayed put");

  await scrollRegion(page, "chat", 0);
  await scrollRegion(page, "side", 150);
  assert.ok((await alphaIn(page, 500, 295, 200, 10)) > 0, "chat stroke stayed put while sidebar scrolled");
  assert.equal(await alphaIn(page, 40, 295, 120, 10), 0);
  assert.ok((await alphaIn(page, 40, 145, 120, 10)) > 0, "sidebar stroke moved with the sidebar");
});

test("regions: anchors are saved and restored", async () => {
  const page = await openApp();
  await openDrawMode(page);
  await pickTool(page, TOOL.pen);
  await scrollRegion(page, "side", 200);
  await drag(page, 40, 300, 160, 300);
  const put = await waitFor(() => puts.find((p) => p.kind === "whiteboard"), 5000);
  assert.equal(put.data[0].anchor, "s:#side");
  assert.ok(put.data[0].pts[0][1] >= 500, "stored in the sidebar's own content coordinates");

  await page.reload();
  await waitFor(() => page.locator("#smudge-host").count());
  await scrollRegion(page, "side", 200);
  assert.ok((await waitFor(async () => (await alphaIn(page, 40, 295, 120, 10)) > 0)), "restored at the same spot in the sidebar");
  await scrollRegion(page, "side", 0);
  assert.equal(await alphaIn(page, 40, 295, 120, 10), 0);
});

test("regions: legacy un-anchored items follow the main scroll area", async () => {
  seed.whiteboard = [{ id: "old", t: "rect", x1: 300, y1: 600, x2: 500, y2: 700, color: "#e05252", sz: 8 }];
  seed.notes = [{ id: "n", x: 600, y: 650, text: "old", color: "#fef9f3", rotation: 0, zIndex: 1, minimized: false }];
  const page = await openApp();
  await page.locator(".postit-card").waitFor({ timeout: 5000 });
  await scrollRegion(page, "chat", 500);
  assert.ok((await waitFor(async () => (await alphaIn(page, 290, 90, 220, 120)) > 0)), "old rectangle scrolled into view with the chat");
  assert.ok(Math.abs((await noteTop(page)) - 150) < 4);
});

test("regions: select and move works on a shape inside a scrolled region", async () => {
  const page = await openApp();
  await openDrawMode(page);
  await pickTool(page, TOOL.pen);
  await scrollRegion(page, "side", 250);
  await drag(page, 40, 300, 160, 300);
  await pickTool(page, TOOL.select);
  await drag(page, 100, 300, 100, 400); // grab the stroke, move down 100px
  await waitFor(async () => (await alphaIn(page, 40, 395, 120, 10)) > 0);
  assert.equal(await alphaIn(page, 40, 295, 120, 10), 0);
  await scrollRegion(page, "side", 0);
  assert.ok((await alphaIn(page, 40, 645, 120, 10)) > 0, "moved shape still tracks the sidebar's scroll");
});
