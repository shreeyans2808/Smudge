import * as esbuild from "esbuild";
import { cpSync, mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const watch = process.argv.includes("--watch");
const outdir = process.env.STICKY_DRAW_OUTDIR || "dist";

// API base URL used by the extension at runtime. Override for prod builds with:
//   STICKY_DRAW_API_BASE=https://your-app.fly.dev npm run build
const apiBase = process.env.STICKY_DRAW_API_BASE || "http://localhost:8787";

mkdirSync(outdir, { recursive: true });

const entryPoints = [
  "src/background/service-worker.ts",
  "src/content/index.ts",
  "src/popup/popup.ts",
  "src/options/options.ts",
  "src/pdf-viewer/viewer.ts",
];

const buildOptions = {
  entryPoints,
  bundle: true,
  outdir,
  outbase: "src",
  format: "esm",
  target: "chrome110",
  sourcemap: true,
  minify: false,
  define: {
    "process.env.STICKY_DRAW_API_BASE": JSON.stringify(apiBase),
  },
  logLevel: "info",
};

function copyStatics() {
  cpSync("manifest.json", path.join(outdir, "manifest.json"));
  cpSync("public/icons", path.join(outdir, "icons"), { recursive: true });
  cpSync("src/popup/popup.html", path.join(outdir, "popup", "popup.html"));
  cpSync("src/options/options.html", path.join(outdir, "options", "options.html"));
  mkdirSync(path.join(outdir, "styles"), { recursive: true });
  cpSync("src/styles/shadow.css", path.join(outdir, "styles", "shadow.css"));

  mkdirSync(path.join(outdir, "pdf-viewer"), { recursive: true });
  cpSync("src/pdf-viewer/viewer.html", path.join(outdir, "pdf-viewer", "viewer.html"));
  cpSync("src/pdf-viewer/viewer.css", path.join(outdir, "pdf-viewer", "viewer.css"));
  // pdf.js's worker runs in its own Worker context, so it's copied as-is
  // rather than bundled into viewer.js — bundling would break its internal
  // importScripts/module-worker expectations.
  cpSync(
    "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
    path.join(outdir, "pdf-viewer", "pdf.worker.min.mjs"),
  );
}

if (watch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  copyStatics();
  console.log("Watching for changes...");
} else {
  await esbuild.build(buildOptions);
  copyStatics();
  console.log(`Build complete. API base: ${apiBase}`);
}
