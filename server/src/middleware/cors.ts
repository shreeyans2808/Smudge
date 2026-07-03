import cors from "cors";

// Only chrome-extension:// origins for this extension's own id(s) are
// allowed — no wildcard, since requests carry an Authorization header.
const allowedIds = (process.env.ALLOWED_EXTENSION_IDS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin) {
      callback(null, true); // non-browser requests (health checks, curl)
      return;
    }
    const allowed = allowedIds.some((id) => origin === `chrome-extension://${id}`);
    callback(allowed ? null : new Error("Not allowed by CORS"), allowed);
  },
});
