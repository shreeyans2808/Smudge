import express from "express";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler } from "./middleware/error-handler";
import { authRouter } from "./routes/auth";
import { notesRouter } from "./routes/notes";
import { whiteboardRouter } from "./routes/whiteboard";
import { accountRouter } from "./routes/account";
import { highlightsRouter } from "./routes/highlights";

const app = express();
app.use(corsMiddleware);
app.use(express.json({ limit: "1mb" }));

app.get("/healthz", (_req, res) => res.status(200).send("ok"));

app.use("/api/auth", authRouter);
app.use("/api/notes", notesRouter);
app.use("/api/whiteboard", whiteboardRouter);
app.use("/api/account", accountRouter);
app.use("/api/highlights", highlightsRouter);

app.use(errorHandler);

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => console.log(`sticky-draw server listening on :${port}`));
