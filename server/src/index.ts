import { app } from "./app";

// Used by Docker/Fly/local `npm start` — a traditional always-on server.
// Not used by the Vercel deploy, which calls the app directly per-request
// instead (see api/index.ts).
const port = Number(process.env.PORT) || 8787;
app.listen(port, () => console.log(`smudge server listening on :${port}`));
