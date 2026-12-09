import { randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { closeDatabase, connectDatabase } from "../src/server/database";

export async function localDatabase() {
  const socket = createServer();
  const port = await new Promise<number>((resolve, reject) => {
    socket.once("error", reject).listen(0, "127.0.0.1", () => {
      const address = socket.address();
      if (!address || typeof address === "string") return reject(new Error("No free PostgreSQL port."));
      socket.close(error => error ? reject(error) : resolve(address.port));
    });
  });
  const password = randomBytes(24).toString("hex");
  const cluster = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(), "mandi-postgres-")),
    port, user: "mandi", password, persistent: false,
    initdbFlags: ["--locale=C", "--encoding=UTF8"],
    postgresFlags: ["-h", "127.0.0.1"],
    onLog: () => {}, onError: () => {},
  });
  await cluster.initialise();
  await cluster.start();
  const url = `postgresql://mandi:${password}@127.0.0.1:${port}/postgres`;
  const pool = connectDatabase(url);
  return { pool, url, stop: async () => { await closeDatabase(pool); await cluster.stop(); } };
}
