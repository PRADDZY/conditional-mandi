import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prepare, serverNow } from "../../../src/server/agreements";
import { board } from "../../../src/server/board";
import { runCommand } from "../../../src/server/commands";
import { envelopeSchema, selectionSchema } from "../../../src/server/contracts";
import { requestDatabase, transaction } from "../../../src/server/database";
import { requireJsonOrigin } from "../../../src/server/http";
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
  if (error instanceof CommandError) return json({ error: error.message, code: error.code }, error.status);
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
  let connection: ReturnType<typeof requestDatabase> | undefined;
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    const demoOnly = process.env.MANDI_DEMO_ONLY === "1";
    if (!token) return json({ workspace: null, demoOnly });
    connection = requestDatabase();
    const { db } = connection;
    const session = await sessionFor(db, token);
    return json({ workspace: session ? await board(db, session) : null, demoOnly });
  } catch (error) {
    return fail(error);
  } finally {
    await connection?.close?.();
  }
}

export async function POST(request: NextRequest) {
  let connection: ReturnType<typeof requestDatabase> | undefined;
  try {
    requireJsonOrigin(request);
    const text = await request.text();
    if (text.length > 24_000) throw new CommandError(413, "The request is too large.");
    const body = requestSchema.parse(JSON.parse(text));
    if (body.action === "invite" && process.env.MANDI_DEMO_ONLY === "1") {
      throw new CommandError(403, "This deployment hosts sample workspaces.");
    }
    connection = requestDatabase();
    const { db } = connection;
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
  } finally {
    await connection?.close?.();
  }
}
