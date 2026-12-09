import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { extractConditions, gemini, GeminiError, PROMPT_VERSION, recommend } from "../src/server/gemini";

const source = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const at = new Date();
const began = performance.now();
const results: { scenario: string; checked: object }[] = [];
let status = "passed";
try {
  const generate = gemini();
  const { fields } = await extractConditions(generate,
    "I can supply 100 kg of red onion. I need ₹26/kg net after freight. Payment within 8 hours after delivery. Price is not negotiable.", "en", at);
  const expected = { quantityKg: "100", minimumRupees: "26", rateUnit: "kg", priceBasis: "net", paymentTrigger: "delivery",
    paymentHours: "8", negotiable: "no", pickupFrom: null, pickupUntil: null } as const;
  const checked = Object.fromEntries(Object.keys(expected).map(key => [key, fields[key as keyof typeof expected].value]));
  results.push({ scenario: "extract-explicit-conditions", checked });
  if (Object.entries(expected).some(([key, value]) => checked[key] !== value)) throw new Error("An extraction check failed.");

  const result = await recommend(generate, { status: "infeasible", blockers: ["farmer-floor"], offerRate: "24", offerUnit: "kg", market: [] });
  results.push({ scenario: "recommend-for-farmer-floor", checked: result });
  if (result.action !== "request-price" || result.observationIds.length) throw new Error("A recommendation check failed.");
} catch (error) {
  status = error instanceof GeminiError && error.status === 503 ? "not-configured" : "failed";
  console.error(error instanceof Error ? error.message : "Gemini smoke failed.");
  if (status === "failed" || !process.argv.includes("--optional")) process.exitCode = 1;
}
await mkdir("verification", { recursive: true });
await writeFile("verification/gemini-live.json", JSON.stringify({ status, source, model: process.env.GEMINI_MODEL || null,
  promptVersion: PROMPT_VERSION, timestamp: at.toISOString(), elapsedMs: Math.round(performance.now() - began), results }, null, 2) + "\n");
console.log(`Gemini smoke ${status}. See verification/gemini-live.json.`);
