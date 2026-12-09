import { randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../app/api/workspace/route";
import { POST as AI } from "../app/api/gemini/route";
import { localDatabase } from "../scripts/local-database";
import { sample } from "../src/domain/sample";
import { closeDatabase, database } from "../src/server/database";
import { migrate } from "../scripts/migrations";
import { digest, SESSION_COOKIE } from "../src/server/session";
import type { Board } from "../src/server/board";
import type { Command } from "../src/server/contracts";
import { PROMPT_VERSION } from "../src/server/gemini";
import { observations } from "../src/domain/market";

let token: string | undefined;
let pg: Awaited<ReturnType<typeof localDatabase>>;
const origin = "http://127.0.0.1:3260";
vi.mock("next/headers", () => ({ cookies: async () => ({
  get: (name: string) => name === "mandi_session" && token ? { value: token } : undefined,
}) }));
const sdk = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("@google/genai", () => ({ GoogleGenAI: class {
  models = { generateContent: sdk.generate };
} }));

function input(body: unknown, site = origin, path = "/api/workspace") {
  return new NextRequest(origin + path, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: site, Host: "127.0.0.1:3260" },
    body: JSON.stringify(body),
  });
}

async function view() {
  return ((await (await GET()).json()) as { workspace: Board }).workspace;
}

async function change(action: "demo" | "switch" | "reset", actorId?: string) {
  const response = await POST(input({ action, actorId }));
  expect(response.status).toBe(200);
  token = response.cookies.get(SESSION_COOKIE)?.value;
  expect(Boolean(token)).toBe(true);
}

async function command(actorId: string, command: Command) {
  const response = await POST(input({ action: "command", envelope: { actorId, key: randomUUID(), command } }));
  if (!response.ok) throw new Error((await response.json()).error);
  return response.json() as Promise<{ entityId: string; version?: number }>;
}

beforeAll(async () => {
  pg = await localDatabase();
  vi.stubEnv("DATABASE_URL", pg.url);
  vi.stubEnv("APP_ORIGIN", origin);
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GEMINI_MODEL", "");
  await migrate(pg.pool);
});
beforeEach(() => { token = undefined; });
afterAll(async () => {
  await closeDatabase(database());
  await pg?.stop();
  vi.unstubAllEnvs();
});

it("covers scope validation, unauthenticated requests and recoverable Gemini failure", async () => {
  expect(await view()).toBeNull();
  expect((await POST(input({ action: "demo" }, "https://example.net"))).status).toBe(403);
  expect((await POST(input({ action: "switch", actorId: randomUUID() }))).status).toBe(401);
  expect((await POST(input({ action: "preview", selection: {} }))).status).toBe(422);
  expect((await AI(input({ task: "extract", statement: "100 kg red onion", locale: "en" }, origin, "/api/gemini"))).status).toBe(401);
  await change("demo");
  const failed = await AI(input({ task: "extract", statement: "100 kg red onion", locale: "en" }, origin, "/api/gemini"));
  expect(failed.status).toBe(503);
  expect((await failed.json()).error).toContain("enter or review the terms manually");
});

it("runs a demo using request-owned connections and disables invitation redemption", async () => {
  vi.stubEnv("MANDI_DATABASE_SCOPE", "request");
  vi.stubEnv("MANDI_DEMO_ONLY", "1");
  try {
    const anonymous = await (await GET()).json();
    expect(anonymous).toEqual({ workspace: null, demoOnly: true });
    const invitation = await POST(input({ action: "invite", code: "A".repeat(43) }));
    expect(invitation.status).toBe(403);
    await change("demo");
    const first = await view();
    expect(first.demo).toBe(true);
    const farmer = first.people.find(person => person.demo_key === "A")!;
    await change("switch", farmer.id);
    expect((await view()).actor.id).toBe(farmer.id);
  } finally {
    vi.stubEnv("MANDI_DATABASE_SCOPE", undefined);
    vi.stubEnv("MANDI_DEMO_ONLY", undefined);
  }
});

it("records first-person lot confirmation and invalidates availability on correction", async () => {
  await change("demo");
  const coordinator = await view();
  const farmer = coordinator.people.find(person => person.demo_key === "E")!;
  const seed = sample();
  const result = await command(coordinator.actor.id, { type: "draftLot", farmerId: farmer.id, terms: seed.lots[4] });
  const lotId = result.entityId;
  expect((await view()).lots.find(lot => lot.id === lotId)).toMatchObject({ state: "draft", understood_at: null, confirmed_at: null });
  await change("switch", farmer.id);
  await command(farmer.id, { type: "understandLot", lotId, version: 1 });
  await command(farmer.id, { type: "confirmLot", lotId, version: 1 });
  expect((await view()).lots.find(lot => lot.id === lotId)?.state).toBe("active");
  await command(farmer.id, { type: "correctLot", lotId, version: 1, terms: { ...seed.lots[4], grams: 110_000 } });
  const revised = (await view()).lots.find(lot => lot.id === lotId);
  expect(revised).toMatchObject({ version: 2, state: "draft", understood_at: null });
});

it("redeems a real workspace invitation once and forbids sample-only changes on that session", async () => {
  const workspaceId = randomUUID();
  const actorId = randomUUID();
  const code = randomBytes(32).toString("base64url");
  await pg.pool.query("INSERT INTO workspaces (id, name, demo) VALUES ($1, 'Growers FPO', false)", [workspaceId]);
  await pg.pool.query("INSERT INTO actors VALUES ($1, $2, 'Farmer member', 'farmer', NULL)", [actorId, workspaceId]);
  await pg.pool.query("INSERT INTO invites VALUES ($1, $2, clock_timestamp() + interval '1 hour')", [digest(code), actorId]);
  expect((await POST(input({ action: "invite", code: randomBytes(32).toString("base64url") }))).status).toBe(401);
  const invite = await POST(input({ action: "invite", code }));
  expect(invite.status).toBe(200);
  const cookie = invite.cookies.get(SESSION_COOKIE);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax" });
  token = cookie?.value;
  expect(await view()).toMatchObject({ demo: false, workspaceName: "Growers FPO", actor: { id: actorId, role: "farmer" } });
  expect((await POST(input({ action: "invite", code }))).status).toBe(401);
  expect((await POST(input({ action: "switch", actorId }))).status).toBe(403);
  expect((await POST(input({ action: "reset" }))).status).toBe(403);
  expect((await POST(input({ action: "demo" }))).cookies.get(SESSION_COOKIE)).toBeUndefined();
  expect((await view()).actor.id).toBe(actorId);
});

it("re-reviews evidence with isolated identities and resets only the selected sample", async () => {
  await change("demo");
  const start = await view();
  const coordinatorToken = token;
  const buyer = start.people.find(person => person.role === "buyer")!;
  const reviewer = start.people.find(person => person.role === "reviewer")!;
  await change("switch", buyer.id);
  await command(buyer.id, { type: "submitBuyerEvidence", scope: "Sample wholesaler registration", evidence: "Synthetic file 2",
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() });
  expect((await view()).reviews[0].status).toBe("submitted");
  await change("switch", reviewer.id);
  await command(reviewer.id, { type: "reviewBuyer", buyerId: buyer.id, decision: "reviewed" });
  expect((await view()).reviews[0]).toMatchObject({ reviewer_id: reviewer.id, status: "reviewed" });
  token = undefined;
  await change("demo");
  const separate = token;
  const second = await view();
  token = coordinatorToken;
  expect(await view()).toBeNull();
  token = separate;
  await change("reset");
  expect((await view()).actor.id).not.toBe(second.actor.id);
  expect((await pg.pool.query("SELECT id FROM actors WHERE id = $1", [reviewer.id])).rowCount).toBe(1);
});

it("audits structured Gemini outcomes, validates source IDs, and rejects stale or excessive requests", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("GEMINI_MODEL", "test-model");
  const ask = (body: object) => AI(input(body, origin, "/api/gemini"));
  const extract = { task: "extract", locale: "en", statement: "100 kg of red onion" };
  try {
    await change("demo");
    const start = await view();
    const buyer = start.people.find(person => person.role === "buyer")!;
    const farmer = start.people.find(person => person.role === "farmer")!;
    const selection = { offerId: start.offers.find(offer => offer.terms.rate.rupees === "29")!.id,
      quoteId: start.quotes[0].id, lotIds: start.lots.filter(lot => lot.state === "active").map(lot => lot.id) };
    const preview = await POST(input({ action: "preview", selection }));
    expect(preview.status).toBe(200);
    const { fingerprint } = await preview.json();
    const recommendation = { task: "recommend", selection, fingerprint };

    await change("switch", buyer.id);
    expect((await ask(extract)).status).toBe(403);
    await change("switch", farmer.id);
    expect((await ask(recommendation)).status).toBe(403);

    const fields: Record<string, { value: string | null; evidence: string | null }> = Object.fromEntries(["quantityKg", "minimumRupees", "rateUnit", "priceBasis", "variety", "quality", "hub",
      "pickupFrom", "pickupUntil", "paymentTrigger", "paymentHours", "negotiable"].map(key => [key, { value: null, evidence: null }]));
    fields.quantityKg = { value: "100", evidence: "100 kg" };
    sdk.generate.mockResolvedValueOnce({ text: JSON.stringify({ fields, questions: [] }) });
    const extracted = await ask(extract);
    expect(extracted.status).toBe(200);
    expect(await extracted.json()).toMatchObject({ extraction: { fields: { quantityKg: fields.quantityKg } }, promptVersion: PROMPT_VERSION });

    await change("switch", start.actor.id);
    expect((await ask({ ...recommendation, fingerprint: "0".repeat(64) })).status).toBe(409);
    expect(sdk.generate).toHaveBeenCalledTimes(1);
    sdk.generate.mockResolvedValueOnce({ text: JSON.stringify({ action: "compare-market", observationIds: ["fabricated", observations[0].id, observations[0].id] }) });
    const valid = await ask(recommendation);
    expect(valid.status).toBe(200);
    expect(await valid.json()).toMatchObject({ fingerprint, recommendation: { action: "compare-market", observationIds: [observations[0].id] } });

    sdk.generate.mockResolvedValueOnce({ text: '{}' }).mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
      .mockRejectedValueOnce(new Error("provider unavailable"));
    for (const status of [502, 504, 502, 429]) expect((await ask(extract)).status).toBe(status);
    expect(sdk.generate).toHaveBeenCalledTimes(5);
    const { rows } = await pg.pool.query(`SELECT task, model, prompt_version, input_revision, status, elapsed_ms
      FROM ai_runs WHERE actor_id = ANY($1::uuid[]) ORDER BY started_at, id`, [[start.actor.id, farmer.id]]);
    expect(rows.map(row => row.status)).toEqual(["validated", "failed", "validated", "failed", "failed", "failed"]);
    expect(rows[2]).toMatchObject({ task: "recommend", model: "test-model", prompt_version: PROMPT_VERSION, input_revision: fingerprint });
    expect(rows.every(row => Number.isInteger(row.elapsed_ms) && row.elapsed_ms >= 0)).toBe(true);
  } finally {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GEMINI_MODEL", "");
    sdk.generate.mockReset();
  }
});
