import { Router } from "express";
import { pool } from "../db";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { asyncHandler } from "../lib/async-handler";

export const accountRouter = Router();

// Deletes the user row; notes/whiteboards cascade-delete via FK constraints.
// This is the "delete my data" self-service action required for compliance.
accountRouter.delete(
  "/",
  requireAuth,
  asyncHandler<AuthedRequest>(async (req, res) => {
    await pool.query(`DELETE FROM users WHERE id = $1`, [req.userId]);
    res.json({ ok: true });
  }),
);
