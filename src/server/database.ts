import pg from "pg";
import type { Pool, PoolClient } from "pg";

let pool: Pool | undefined;
const connected = new WeakMap<Pool, Set<Promise<void>>>();

export function connectDatabase(connectionString: string): Pool {
  const db = new pg.Pool({ connectionString, max: 12, connectionTimeoutMillis: 5000 });
  const sockets = new Set<Promise<void>>();
  connected.set(db, sockets);
  db.on("connect", client => {
    const closed = new Promise<void>(resolve => client.once("end", resolve));
    sockets.add(closed);
    void closed.then(() => sockets.delete(closed));
  });
  db.on("error", error => {
    console.error("PostgreSQL idle connection failed:", "code" in error ? error.code : error.name);
  });
  return db;
}

export async function closeDatabase(db: Pool) {
  await db.end();
  // The pool can resolve end() before the last client socket has closed.
  await Promise.all(connected.get(db) ?? []);
}

export function database(): Pool {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
    pool = connectDatabase(process.env.DATABASE_URL);
  }
  return pool;
}

export function requestDatabase() {
  if (process.env.MANDI_DATABASE_SCOPE !== "request") return { db: database() };
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const db = connectDatabase(process.env.DATABASE_URL);
  return { db, close: () => closeDatabase(db) };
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
