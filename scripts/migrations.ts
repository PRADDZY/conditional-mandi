import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { transaction } from "../src/server/database";

export async function migrate(pool: Pool) {
  const files = ["001_initial.sql", "002_ai_runs.sql", "003_sample_reset.sql"];
  const sql = await Promise.all(files.map(file => readFile(new URL("../db/" + file, import.meta.url), "utf8")));
  await transaction(pool, async db => {
    await db.query("SELECT pg_advisory_xact_lock(764833)");
    await db.query("CREATE TABLE IF NOT EXISTS mandi_migrations (version integer PRIMARY KEY)");
    const existing = await db.query<{ version: number }>("SELECT version FROM mandi_migrations");
    const applied = new Set(existing.rows.map(row => row.version));
    for (const [index, script] of sql.entries()) {
      const version = index + 1;
      if (applied.has(version)) continue;
      await db.query(script);
      await db.query("INSERT INTO mandi_migrations VALUES ($1)", [version]);
    }
  });
}
