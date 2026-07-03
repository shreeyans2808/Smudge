import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { pool } from "../db";

async function run(): Promise<void> {
  const files = readdirSync(__dirname)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(__dirname, file), "utf8");
    await pool.query(sql);
    console.log(`Applied ${file}`);
  }
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
