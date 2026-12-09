import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { cpus, platform } from "node:os";
import { ENGINE_VERSION, search } from "../src/domain/engine";
import { sample } from "../src/domain/sample";
import { PROMPT_VERSION } from "../src/server/gemini";
import { verificationReport } from "./verification-report";

const now = new Date();
const fixture = sample(now);
const lots = Array.from({ length: 15 }, (_, index) => ({
  ...fixture.lots[index % fixture.lots.length], id: `lot-${index}`, farmerId: `farmer-${index}`, version: 1,
  grams: 40_000,
}));
const offer = { ...fixture.offers[2], id: "offer", buyerId: "buyer", version: 1 };
const quote = { ...fixture.quote, id: "quote", version: 1 };
const runs = [];
for (let run = 0; run < 5; run++) {
  const start = performance.now();
  const result = search(lots, offer, quote, +now);
  runs.push({ ms: Math.round((performance.now() - start) * 100) / 100, subsets: result.searched, result: result.status });
}
const digest = async (path: string) => createHash("sha256").update(await readFile(path)).digest("hex");
const source = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const verification = await verificationReport(source);
const evidence = {
  source,
  trackedChanges: Boolean(execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim()),
  lockfileSha256: await digest("package-lock.json"),
  fixtureSha256: await digest("src/domain/sample.ts"),
  migrations: (await readdir("db")).filter(file => file.endsWith(".sql")).sort(),
  engineVersion: ENGINE_VERSION,
  promptVersion: PROMPT_VERSION,
  verification: verification.summary,
  runtime: process.version,
  platform: platform(),
  processor: cpus()[0]?.model,
  benchmark: { lots: 15, runs },
};
await mkdir("verification", { recursive: true });
await writeFile("verification/release-evidence.json", JSON.stringify(evidence, null, 2) + "\n");
await writeFile("verification/summary.md", verification.markdown);
console.log(JSON.stringify(evidence, null, 2));
if (process.argv.includes("--enforce") && verification.failures.length) {
  for (const failure of verification.failures) console.error(failure);
  process.exitCode = 1;
}
