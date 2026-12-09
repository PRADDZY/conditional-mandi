import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { actors, sample } from "../domain/sample";
import type { SampleRole } from "../domain/sample";
import { transaction } from "./database";

export type Actor = { id: string; workspace_id: string; name: string; role: SampleRole; demo_key: string | null };
export type Session = Actor & { demo: boolean; workspace_name: string };
export const SESSION_COOKIE = "mandi_session";

export class CommandError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) {
    super(message);
  }
}

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function sessionFor(db: Pool, token?: string): Promise<Session | undefined> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  const result = await db.query<Session>(
    `SELECT a.*, w.demo, w.name AS workspace_name FROM sessions s
     JOIN actors a ON a.id = s.actor_id JOIN workspaces w ON w.id = a.workspace_id
     WHERE s.token_hash = $1 AND s.expires_at > clock_timestamp()`, [digest(token)],
  );
  return result.rows[0];
}

async function issue(db: PoolClient, actorId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.query("INSERT INTO sessions VALUES ($1, $2, clock_timestamp() + interval '12 hours')", [digest(token), actorId]);
  return token;
}

async function seedDemo(db: PoolClient): Promise<string> {
    const workspace = randomUUID();
    const seed = sample();
    const ids = new Map<string, string>();
    await db.query("INSERT INTO workspaces (id, name, demo) VALUES ($1, $2, true)", [workspace, "Nashik Growers FPO"]);
    for (const actor of actors) {
      const id = randomUUID();
      ids.set(actor.key, id);
      await db.query("INSERT INTO actors VALUES ($1, $2, $3, $4, $5)", [id, workspace, actor.name, actor.role, actor.key]);
    }
    const coordinator = ids.get("coordinator")!;
    const buyer = ids.get("buyer")!;
    for (const [index, terms] of seed.lots.entries()) {
      const id = randomUUID();
      await db.query("INSERT INTO lots VALUES ($1, $2, $3, 1, $4)", [id, workspace, ids.get("ABCDE"[index]), index === 4 ? "draft" : "active"]);
      await db.query(
        `INSERT INTO lot_versions (lot_id, version, terms, recorded_by, understood_at, confirmed_at)
         VALUES ($1, 1, $2, $3, clock_timestamp(), CASE WHEN $4 THEN clock_timestamp() END)`,
        [id, terms, coordinator, index !== 4],
      );
    }
    for (const terms of seed.offers) {
      await db.query("INSERT INTO offers VALUES ($1, $2, $3, $4)", [randomUUID(), workspace, buyer, terms]);
    }
    await db.query("INSERT INTO quotes VALUES ($1, $2, $3)", [randomUUID(), workspace, seed.quote]);
    await db.query(
      `INSERT INTO buyer_reviews VALUES ($1, $2, 'reviewed', 'Sample license document CM-01', 'Synthetic buyer identity',
       $3, clock_timestamp(), clock_timestamp() + interval '7 days')`, [workspace, buyer, ids.get("reviewer")],
    );
    return issue(db, coordinator);
}

export async function createDemo(pool: Pool): Promise<string> {
  return transaction(pool, seedDemo);
}

export async function switchDemo(pool: Pool, session: Session, actorId: string, oldToken: string) {
  if (!session.demo) throw new CommandError(403, "Role switching is available in sample workspaces.");
  return transaction(pool, async db => {
    const target = await db.query("SELECT id FROM actors WHERE id = $1 AND workspace_id = $2", [actorId, session.workspace_id]);
    if (!target.rowCount) throw new CommandError(404, "Sample actor not found.");
    const revoked = await db.query("DELETE FROM sessions WHERE token_hash = $1", [digest(oldToken)]);
    if (!revoked.rowCount) throw new CommandError(409, "Your sample role changed. Reload the workspace.");
    return issue(db, actorId);
  });
}

export async function redeemInvite(pool: Pool, invite: string) {
  return transaction(pool, async db => {
    const result = await db.query<{ actor_id: string }>(
      "DELETE FROM invites WHERE token_hash = $1 AND expires_at > clock_timestamp() RETURNING actor_id", [digest(invite)],
    );
    if (!result.rowCount) throw new CommandError(401, "This workspace invitation is invalid or expired.");
    return issue(db, result.rows[0].actor_id);
  });
}

export async function resetDemo(pool: Pool, session: Session) {
  if (!session.demo) throw new CommandError(403, "Only a sample workspace can be reset.");
  return transaction(pool, async db => {
    await db.query("SET CONSTRAINTS ALL DEFERRED");
    const removed = await db.query("DELETE FROM workspaces WHERE id = $1 AND demo = true", [session.workspace_id]);
    if (!removed.rowCount) throw new CommandError(409, "This sample workspace was already reset.");
    return seedDemo(db);
  });
}
