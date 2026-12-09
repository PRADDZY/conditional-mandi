import { readFile } from "node:fs/promises";
import pg from "pg";
import type { Pool, PoolClient } from "pg";

let pool: Pool | undefined;

export function database(): Pool {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 12, connectionTimeoutMillis: 5000 });
  }
  return pool;
}

export async function transaction<T>(pool: Pool, run: (db: PoolClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const result = await run(db);
      await db.query("COMMIT");
      return result;
    } catch (error) {
      await db.query("ROLLBACK");
      const code = (error as { code?: string }).code;
      if (attempt === 2 || (code !== "40001" && code !== "40P01")) throw error;
    } finally {
      db.release();
    }
  }
}

export async function migrate(pool: Pool) {
  const scripts = [
    new URL("../../db/001_initial.sql", import.meta.url),
    new URL("../../db/002_ai_runs.sql", import.meta.url),
  ];
  const sql = await Promise.all(scripts.map(script => readFile(script, "utf8")));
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
