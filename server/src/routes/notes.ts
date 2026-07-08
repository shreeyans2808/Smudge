import { Router } from "express";
import { pool } from "../db";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { putNotesSchema, MAX_NOTES_BYTES } from "../lib/validation";
import { asyncHandler } from "../lib/async-handler";

export const notesRouter = Router();

notesRouter.get(
  "/",
  requireAuth,
  asyncHandler<AuthedRequest>(async (req, res) => {
    const pageKey = String(req.query.pageKey ?? "");
    if (!pageKey) {
      res.status(400).json({ error: "pageKey is required" });
      return;
    }
    const result = await pool.query<{ data: unknown }>(
      `SELECT data FROM notes WHERE page_key = $1 AND user_id = $2`,
      [pageKey, req.userId],
    );
    res.json({ notes: result.rows[0]?.data ?? [] });
  }),
);

notesRouter.put(
  "/",
  requireAuth,
  asyncHandler<AuthedRequest>(async (req, res) => {
    const parsed = putNotesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Invalid payload", details: parsed.error.flatten() });
      return;
    }
    const { pageKey, notes } = parsed.data;
    const serialized = JSON.stringify(notes);
    if (Buffer.byteLength(serialized) > MAX_NOTES_BYTES) {
      res.status(413).json({ error: "Notes payload too large (max 256 KB)" });
      return;
    }
    await pool.query(
      `INSERT INTO notes (user_id, page_key, data)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (page_key, user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [req.userId, pageKey, serialized],
    );
    res.json({ ok: true });
  }),
);
