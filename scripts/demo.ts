import { spawn } from "node:child_process";
import { cp } from "node:fs/promises";
import { resolve } from "node:path";
import { migrate } from "./migrations";
import { localDatabase } from "./local-database";

const pg = await localDatabase();
try {
  await migrate(pg.pool);
  const port = process.env.PORT ?? "3000";
  const production = process.argv.includes("--production");
  if (production) await cp(".next/static", ".next/standalone/.next/static", { recursive: true });
  const args = production ? [resolve(".next/standalone/server.js")]
    : [resolve("node_modules/next/dist/bin/next"), "dev", "-H", "127.0.0.1", "-p", port];
  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: pg.url, NEXT_TELEMETRY_DISABLED: "1", HOSTNAME: "127.0.0.1", PORT: port },
  });
  const interrupt = () => child.kill();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  process.exitCode = await new Promise<number>((resolve, reject) => {
    child.once("exit", (code, signal) => resolve(signal ? 0 : code ?? 1));
    child.once("error", reject);
  });
  process.removeListener("SIGINT", interrupt);
  process.removeListener("SIGTERM", interrupt);
} finally {
  await pg.stop();
}
