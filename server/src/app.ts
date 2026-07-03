import express from "express";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler } from "./middleware/error-handler";
import { authRouter } from "./routes/auth";
import { notesRouter } from "./routes/notes";
import { whiteboardRouter } from "./routes/whiteboard";
import { accountRouter } from "./routes/account";
import { highlightsRouter } from "./routes/highlights";
import { privacyRouter } from "./routes/privacy";
import { renderAboutPage } from "./routes/about";

// The Express app itself, with no listen() call — shared between the
// always-on entry point (index.ts, used by Docker/Fly/local `npm start`)
// and the Vercel serverless entry point (api/index.ts), which needs the
// app as a plain request handler rather than something bound to a port.
export const app = express();
app.use(corsMiddleware);
app.use(express.json({ limit: "1mb" }));

app.get("/healthz", (_req, res) => res.status(200).send("ok"));
app.use("/privacy", privacyRouter);
// Also served at the bare domain root, so the Web Store's "Homepage URL"
// field (or anyone just visiting the URL directly) lands on something
// real instead of a bare API 404.
app.get(["/", "/about"], (_req, res) => {
  res.type("html").send(renderAboutPage());
});

app.use("/api/auth", authRouter);
app.use("/api/notes", notesRouter);
app.use("/api/whiteboard", whiteboardRouter);
app.use("/api/account", accountRouter);
app.use("/api/highlights", highlightsRouter);

app.use(errorHandler);
