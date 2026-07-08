import { Router } from "express";
import { pool } from "../db";
import { verifyGoogleAccessToken } from "../lib/google-verify";
import { signSession } from "../lib/jwt";
import { asyncHandler } from "../lib/async-handler";

export const authRouter = Router();

authRouter.post(
  "/google",
  asyncHandler(async (req, res) => {
    const accessToken = req.body?.accessToken;
    if (typeof accessToken !== "string") {
      res.status(400).json({ error: "accessToken is required" });
      return;
    }

    let identity;
    try {
      identity = await verifyGoogleAccessToken(accessToken);
    } catch {
      res.status(401).json({ error: "Invalid Google access token" });
      return;
    }

    const result = await pool.query<{ id: string; email: string }>(
      `INSERT INTO users (google_sub, email)
       VALUES ($1, $2)
       ON CONFLICT (google_sub) DO UPDATE SET email = EXCLUDED.email
       RETURNING id, email`,
      [identity.sub, identity.email],
    );
    const user = result.rows[0]!;
    const token = signSession({ userId: user.id });
    res.json({ token, userId: user.id, email: user.email });
  }),
);
