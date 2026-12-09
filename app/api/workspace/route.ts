import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prepare, serverNow } from "../../../src/server/agreements";
import { board } from "../../../src/server/board";
import { runCommand } from "../../../src/server/commands";
import { envelopeSchema, selectionSchema } from "../../../src/server/contracts";
import { database, transaction } from "../../../src/server/database";
import { CommandError, createDemo, redeemInvite, resetDemo, SESSION_COOKIE, sessionFor, switchDemo } from "../../../src/server/session";

export const runtime = "nodejs";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("demo") }),
  z.object({ action: z.literal("reset") }),
  z.object({ action: z.literal("switch"), actorId: z.uuid() }),
  z.object({ action: z.literal("invite"), code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }),
  z.object({ action: z.literal("preview"), selection: selectionSchema }),
  z.object({ action: z.literal("command"), envelope: envelopeSchema }),
]);

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function fail(error: unknown) {
  if (error instanceof CommandError) return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError) return json({ error: error.issues[0]?.message ?? "Review the entered fields.", field: error.issues[0]?.path }, 422);
  if (error instanceof SyntaxError) return json({ error: "Invalid request." }, 400);
  console.error("Workspace request failed:", error instanceof Error ? error.name : "Unknown error");
  return json({ error: "The workspace is temporarily unavailable." }, 503);
}

function withSession(token: string, request: NextRequest) {
  const response = json({ ok: true });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: request.nextUrl.protocol === "https:" || process.env.APP_ORIGIN?.startsWith("https:"),
    sameSite: "lax", path: "/", maxAge: 12 * 60 * 60,
  });
  return response;
}

export async function GET() {
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!token) return json({ workspace: null });
    const db = database();
    const session = await sessionFor(db, token);
    return json({ workspace: session ? await board(db, session) : null });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    const expected = process.env.APP_ORIGIN;
    const allowedOrigin = !origin || (expected ? origin === expected
      : /^https?:\/\//.test(origin) && new URL(origin).host === request.headers.get("host"));
    if (!allowedOrigin || request.headers.get("sec-fetch-site") === "cross-site") {
      throw new CommandError(403, "Use the workspace from its own origin.");
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new CommandError(415, "Use JSON for this request.");
    const text = await request.text();
    if (text.length > 24_000) throw new CommandError(413, "The request is too large.");
    const body = requestSchema.parse(JSON.parse(text));
    const db = database();
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    const session = await sessionFor(db, token);
    if (body.action === "demo") return session ? json({ ok: true }) : withSession(await createDemo(db), request);
    if (body.action === "invite") return withSession(await redeemInvite(db, body.code), request);
    if (!session || !token) throw new CommandError(401, "Open your workspace again.");
    if (body.action === "switch") return withSession(await switchDemo(db, session, body.actorId, token), request);
    if (body.action === "reset") return withSession(await resetDemo(db, session), request);
    if (body.action === "preview") {
      const { result, fingerprint } = await transaction(db, async client => prepare(client, session, body.selection, await serverNow(client)));
      return json({ result, fingerprint });
    }
    return json(await runCommand(db, session, body.envelope));
  } catch (error) {
    return fail(error);
  }
}
