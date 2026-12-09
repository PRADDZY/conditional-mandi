import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { migrate } from "../src/server/database";
import { localDatabase } from "./local-database";

const pg = await localDatabase();
try {
  await migrate(pg.pool);
  const port = process.env.PORT ?? "3000";
  const mode = process.argv.includes("--production") ? "start" : "dev";
  const child = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), mode, "-H", "127.0.0.1", "-p", port], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: pg.url, NEXT_TELEMETRY_DISABLED: "1" },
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
