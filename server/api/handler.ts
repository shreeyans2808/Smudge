// Vercel's Node.js runtime calls whatever a file under api/ default-exports
// as a plain (req, res) request handler — an Express app already matches
// that shape, so no adapter/wrapper library is needed, just exporting it
// directly instead of calling .listen() (that part happens in src/index.ts,
// for the traditional always-on hosts instead).
import { app } from "../src/app";

export default app;
