import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { comparableMarkets } from "../../../src/domain/market";
import { prepare, serverNow } from "../../../src/server/agreements";
import { selectionSchema } from "../../../src/server/contracts";
import { requestDatabase, transaction } from "../../../src/server/database";
import { extractConditions, gemini, GeminiError, locales, PROMPT_VERSION, recommend } from "../../../src/server/gemini";
import { requireJsonOrigin } from "../../../src/server/http";
import { CommandError, digest, SESSION_COOKIE, sessionFor } from "../../../src/server/session";

export const runtime = "nodejs";
const schema = z.discriminatedUnion("task", [
  z.object({ task: z.literal("extract"), statement: z.string().trim().min(3).max(2000), locale: z.enum(locales) }),
  z.object({ task: z.literal("recommend"), selection: selectionSchema, fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }),
]);

export async function POST(request: Request) {
  let runId: string | undefined;
  let connection: ReturnType<typeof requestDatabase> | undefined;
  const started = Date.now();
  try {
    requireJsonOrigin(request);
    const text = await request.text();
    if (text.length > 10_000) throw new CommandError(413, "The request is too large.");
    const input = schema.parse(JSON.parse(text));
    connection = requestDatabase();
    const { db } = connection;
    const session = await sessionFor(db, (await cookies()).get(SESSION_COOKIE)?.value);
    if (!session) throw new CommandError(401, "Open your workspace again.");
    if (input.task === "extract" ? !["farmer", "coordinator"].includes(session.role) : session.role !== "coordinator") {
      throw new CommandError(403, "This Gemini task belongs to a different role.");
    }
    const generate = gemini();
    runId = await transaction(db, async client => {
      await client.query("SELECT id FROM workspaces WHERE id = $1 FOR UPDATE", [session.workspace_id]);
      const count = (await client.query<{ count: string }>(
        "SELECT COUNT(*) FROM ai_runs WHERE workspace_id = $1 AND started_at > clock_timestamp() - interval '1 minute'",
        [session.workspace_id],
      )).rows[0].count;
      if (+count >= 6) throw new CommandError(429, "Wait a minute before making another Gemini request.");
      const id = randomUUID();
      await client.query(
        `INSERT INTO ai_runs (id, workspace_id, actor_id, task, model, prompt_version, input_revision, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'running')`,
        [id, session.workspace_id, session.id, input.task, process.env.GEMINI_MODEL, PROMPT_VERSION,
          input.task === "extract" ? digest(input.statement) : input.fingerprint],
      );
      return id;
    });
    const result = input.task === "extract"
      ? { extraction: await extractConditions(generate, input.statement, input.locale, new Date()) }
      : await transaction(db, async client => {
        const calculated = await prepare(client, session, input.selection, await serverNow(client));
        if (calculated.fingerprint !== input.fingerprint) throw new CommandError(409, "Terms changed. Recalculate before requesting guidance.");
        return calculated;
      }).then(async calculated => ({
        recommendation: await recommend(generate, {
          status: calculated.result.status, blockers: calculated.result.blockers.map(block => block.code),
          offerRate: calculated.offer.rate.rupees, offerUnit: calculated.offer.rate.unit,
          netPaise: calculated.result.candidate?.netPaise, quantityGrams: calculated.result.candidate?.grams,
          market: comparableMarkets(calculated.offer.variety),
        }),
        fingerprint: calculated.fingerprint,
      }));
    await db.query("UPDATE ai_runs SET status = 'validated', elapsed_ms = $2 WHERE id = $1", [runId, Date.now() - started]);
    return NextResponse.json({ ...result, source: "live", promptVersion: PROMPT_VERSION },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (runId && connection) {
      await connection.db.query("UPDATE ai_runs SET status = 'failed', elapsed_ms = $2 WHERE id = $1", [runId, Date.now() - started])
        .catch(() => undefined);
    }
    if (error instanceof CommandError || error instanceof GeminiError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof SyntaxError || error instanceof z.ZodError) return NextResponse.json({ error: "Review the Gemini input." }, { status: 422 });
    return NextResponse.json({ error: "Gemini is temporarily unavailable. Continue with the manual fields." }, { status: 503 });
  } finally {
    await connection?.close?.();
  }
}
