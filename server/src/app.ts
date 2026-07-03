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
// and the Vercel serverless entry point (api/handler.ts), which needs the
// app as a plain request handler rather than something bound to a port.
export const app = express();
app.use(corsMiddleware);
app.use(express.json({ limit: "1mb" }));

app.get("/healthz", (_req, res) => res.status(200).send("ok"));
app.use("/privacy", privacyRouter);
// NOTE: deliberately not also served at bare "/" — that specific path
// reliably crashes on Vercel's Node runtime (FUNCTION_INVOCATION_FAILED)
// for reasons that didn't reproduce locally and weren't worth chasing
// further; /about works fine and is what actually gets used (e.g. as the
// Web Store's Homepage URL field).
app.get("/about", (_req, res) => {
  res.type("html").send(renderAboutPage());
});

app.use("/api/auth", authRouter);
app.use("/api/notes", notesRouter);
app.use("/api/whiteboard", whiteboardRouter);
app.use("/api/account", accountRouter);
app.use("/api/highlights", highlightsRouter);

app.use(errorHandler);
