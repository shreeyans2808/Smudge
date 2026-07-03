import type { NextFunction, Request, Response } from "express";
import { verifySession } from "../lib/jwt";

export interface AuthedRequest extends Request {
  userId?: string;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: "Missing bearer token" });
    return;
  }
  try {
    const { userId } = verifySession(token);
    req.userId = userId;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session" });
  }
}
