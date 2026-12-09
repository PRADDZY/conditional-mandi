import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { ENGINE_VERSION, evaluate } from "../domain/engine";
import type { LotTerms } from "../domain/terms";
import { activeAgreement, prepare, readiness, serverNow } from "./agreements";
import type { Agreement, Snapshot } from "./agreements";
import type { Command, CommandReceipt, Envelope } from "./contracts";
import { transaction } from "./database";
import { fulfil } from "./fulfilment";
import { CommandError, digest } from "./session";
import type { Session } from "./session";

type LotCommand = Extract<Command, { lotId: string }>;
type AgreementCommand = Extract<Command, { agreementId: string }>;
type Result = CommandReceipt;

export function requireRole(session: Session, ...roles: Session["role"][]) {
  if (!roles.includes(session.role)) throw new CommandError(403, "This action belongs to a different role.");
}

async function requireActor(db: PoolClient, session: Session, id: string, role: Session["role"]) {
  const match = await db.query("SELECT 1 FROM actors WHERE workspace_id = $1 AND id = $2 AND role = $3", [session.workspace_id, id, role]);
  if (!match.rowCount) throw new CommandError(404, "Actor not found in this workspace.");
}

async function invalidate(db: PoolClient, id: string, version: number) {
  await db.query("UPDATE reservations SET active = false WHERE agreement_id = $1 AND version = $2 AND active", [id, version]);
  await db.query("UPDATE agreements SET state = 'invalid', updated_at = clock_timestamp() WHERE id = $1 AND version = $2", [id, version]);
}

async function invalidateForLot(db: PoolClient, workspace: string, id: string) {
  const affected = await db.query<{ id: string; version: number }>(
    `SELECT a.id, a.version FROM agreements a JOIN revisions r ON (a.id, a.version) = (r.agreement_id, r.version)
     WHERE a.workspace_id = $1 AND a.state = 'open' AND r.snapshot->'lots' @> $2::jsonb`,
    [workspace, JSON.stringify([{ id }])],
  );
  for (const row of affected.rows) await invalidate(db, row.id, row.version);
}

async function updateLot(db: PoolClient, session: Session, command: LotCommand): Promise<Result> {
  const found = await db.query<{ id: string; farmer_id: string; version: number; state: string; understood_at: Date | null }>(
    `SELECT l.*, v.understood_at FROM lots l JOIN lot_versions v ON (l.id, l.version) = (v.lot_id, v.version)
     WHERE l.workspace_id = $1 AND l.id = $2 FOR UPDATE OF l`, [session.workspace_id, command.lotId],
  );
  const lot = found.rows[0];
  if (!lot) throw new CommandError(404, "Lot not found.");
  if (lot.version !== command.version) throw new CommandError(409, "The lot changed. Review its current terms.");
  const own = session.role === "farmer" && lot.farmer_id === session.id;
  const coordinator = session.role === "coordinator";
  if (!own && !coordinator) throw new CommandError(403, "This lot belongs to another farmer.");
  if (lot.state === "handed_over") throw new CommandError(409, "Record a fulfilment issue for produce already handed over.");
  switch (command.type) {
    case "correctLot":
      await invalidateForLot(db, session.workspace_id, lot.id);
      await db.query("UPDATE lots SET version = version + 1, state = 'draft' WHERE id = $1", [lot.id]);
      await insertLotVersion(db, session, lot.id, lot.version + 1, command.terms);
      return { entityId: lot.id, version: lot.version + 1 };
    case "understandLot":
      if (!own || lot.state !== "draft") throw new CommandError(403, "The farmer confirms a draft's meaning.");
      await db.query("UPDATE lot_versions SET understood_at = COALESCE(understood_at, clock_timestamp()) WHERE lot_id = $1 AND version = $2", [lot.id, lot.version]);
      break;
    case "confirmLot":
      if (!own || lot.state !== "draft" || !lot.understood_at) throw new CommandError(409, "The farmer must confirm the draft's meaning before confirming stock.");
      await db.query("UPDATE lot_versions SET confirmed_at = clock_timestamp() WHERE lot_id = $1 AND version = $2", [lot.id, lot.version]);
      await db.query("UPDATE lots SET state = 'active' WHERE id = $1", [lot.id]);
      break;
    case "withdrawLot":
      if (lot.state !== "active") throw new CommandError(409, "Only confirmed stock can be withdrawn.");
      await invalidateForLot(db, session.workspace_id, lot.id);
      await db.query("UPDATE lots SET state = 'withdrawn' WHERE id = $1", [lot.id]);
      break;
  }
  return { entityId: lot.id, version: lot.version };
}

async function insertLotVersion(db: PoolClient, session: Session, lotId: string, version: number, terms: LotTerms) {
  await db.query("INSERT INTO lot_versions (lot_id, version, terms, recorded_by) VALUES ($1, $2, $3, $4)",
    [lotId, version, terms, session.id]);
}

async function transactAgreement(db: PoolClient, session: Session, agreement: Agreement, command: AgreementCommand, now: number): Promise<Result> {
  const { id, version, snapshot, state } = agreement;
  if (state !== "open") throw new CommandError(409, "This proposal needs a current revision.");
  const lots = snapshot.lots.filter(lot => lot.farmerId === session.id);
  const party = lots.length > 0 || snapshot.offer.buyerId === session.id;
  switch (command.type) {
    case "decline":
      if (!party) throw new CommandError(403, "Only a party to the proposal can decline it.");
      await invalidate(db, id, version);
      break;
    case "accept": {
      if (!party) throw new CommandError(403, "Only a party to the proposal can accept it.");
      if (evaluate(snapshot.lots, snapshot.offer, snapshot.quote, now)?.blockers.length) {
        throw new CommandError(409, "The reviewed terms have expired or no longer fit.");
      }
      const current = await db.query<{ id: string; version: number; state: string }>(
        "SELECT id, version, state FROM lots WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE",
        [snapshot.lots.map(lot => lot.id)],
      );
      if (current.rows.length !== snapshot.lots.length || current.rows.some(row => row.state !== "active"
        || snapshot.lots.find(lot => lot.id === row.id)?.version !== row.version)) {
        throw new CommandError(409, "Stock changed. Ask the coordinator to prepare a new proposal.");
      }
      const expiry = new Date(Math.min(Date.parse(snapshot.offer.expiresAt), Date.parse(snapshot.quote.expiresAt)));
      for (const lot of lots) {
        const conflict = await db.query(
          "SELECT 1 FROM reservations WHERE lot_id = $1 AND active AND agreement_id <> $2", [lot.id, id],
        );
        if (conflict.rowCount) throw new CommandError(409, "This stock was reserved by another shipment.");
        await db.query(
          `INSERT INTO reservations (agreement_id, version, lot_id, expires_at) VALUES ($1, $2, $3, $4)
           ON CONFLICT (agreement_id, version, lot_id) DO NOTHING`, [id, version, lot.id, expiry],
        );
      }
      await db.query("INSERT INTO acceptances (agreement_id, version, actor_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        [id, version, session.id]);
      break;
    }
    case "book": {
      requireRole(session, "coordinator");
      const current = await readiness(db, agreement, session.workspace_id, now);
      if (current.status !== "awaiting-booking") throw new CommandError(409, "Confirm current approvals and buyer review before recording a booking.");
      await db.query(
        `INSERT INTO bookings (agreement_id, version, reference, recorded_by) VALUES ($1, $2, $3, $4)
         ON CONFLICT (agreement_id, version) DO UPDATE SET reference = excluded.reference,
         recorded_by = excluded.recorded_by, confirmed_at = clock_timestamp(), cancelled_at = NULL`,
        [id, version, command.reference, session.id],
      );
      break;
    }
    case "cancelBooking": {
      requireRole(session, "coordinator");
      const updated = await db.query("UPDATE bookings SET cancelled_at = clock_timestamp() WHERE agreement_id = $1 AND version = $2 AND cancelled_at IS NULL", [id, version]);
      if (!updated.rowCount) throw new CommandError(409, "There is no active booking to cancel.");
      break;
    }
    default:
      throw new CommandError(409, "This transition requires the fulfilment workflow.");
  }
  return { entityId: id, version };
}

async function apply(db: PoolClient, session: Session, command: Command, now: number): Promise<Result> {
  if ("lotId" in command) return updateLot(db, session, command);
  if ("agreementId" in command) {
    const agreement = await activeAgreement(db, session.workspace_id, command.agreementId, command.version);
    if (command.type !== "accept" && command.type !== "decline" && command.type !== "book" && command.type !== "cancelBooking") {
      return fulfil(db, session, agreement, command, now);
    }
    return transactAgreement(db, session, agreement, command, now);
  }
  const workspace = session.workspace_id;
  const id = randomUUID();
  switch (command.type) {
    case "draftLot":
      requireRole(session, "coordinator", "farmer");
      if (session.role === "farmer" && command.farmerId !== session.id) throw new CommandError(403, "A farmer can enter their own lot.");
      await requireActor(db, session, command.farmerId, "farmer");
      await db.query("INSERT INTO lots VALUES ($1, $2, $3, 1, 'draft')", [id, workspace, command.farmerId]);
      await insertLotVersion(db, session, id, 1, command.terms);
      return { entityId: id, version: 1 };
    case "addOffer":
      requireRole(session, "coordinator", "buyer");
      if (session.role === "buyer" && command.buyerId !== session.id) throw new CommandError(403, "A buyer can enter their own offer.");
      await requireActor(db, session, command.buyerId, "buyer");
      await db.query("INSERT INTO offers VALUES ($1, $2, $3, $4)", [id, workspace, command.buyerId, command.terms]);
      return { entityId: id };
    case "addQuote":
      requireRole(session, "coordinator");
      await db.query("INSERT INTO quotes VALUES ($1, $2, $3)", [id, workspace, command.terms]);
      return { entityId: id };
    case "submitBuyerEvidence":
      requireRole(session, "buyer");
      if (Date.parse(command.expiresAt) <= now) throw new CommandError(422, "Evidence must have a future expiry.");
      await db.query(
        `INSERT INTO buyer_reviews (workspace_id, buyer_id, status, evidence, scope, expires_at)
         VALUES ($1, $2, 'submitted', $3, $4, $5)
         ON CONFLICT (workspace_id, buyer_id) DO UPDATE SET status = 'submitted', evidence = excluded.evidence,
         scope = excluded.scope, expires_at = excluded.expires_at, reviewer_id = NULL, reviewed_at = NULL`,
        [workspace, session.id, command.evidence, command.scope, command.expiresAt],
      );
      return { entityId: session.id };
    case "reviewBuyer": {
      requireRole(session, "reviewer");
      const updated = await db.query(
        `UPDATE buyer_reviews SET status = $1, reviewer_id = $2, reviewed_at = clock_timestamp()
         WHERE workspace_id = $3 AND buyer_id = $4 AND status = 'submitted' AND expires_at > $5`,
        [command.decision, session.id, workspace, command.buyerId, new Date(now)],
      );
      if (!updated.rowCount) throw new CommandError(409, "There is no current evidence to review.");
      return { entityId: command.buyerId };
    }
    case "publish": {
      const { result, lots, offer, quote, fingerprint } = await prepare(db, session, command.selection, now);
      if (fingerprint !== command.fingerprint) throw new CommandError(409, "The preview changed. Calculate again before publishing.");
      if (result.status !== "feasible" || !result.candidate) throw new CommandError(422, "Only a feasible proposal can be published.");
      const agreementId = command.selection.agreementId ?? id;
      const previous = command.selection.version ?? 0;
      const version = previous + 1;
      const candidate = result.candidate;
      const snapshot: Snapshot = {
        lots: lots.filter(lot => candidate.allocations.some(allocation => allocation.lotId === lot.id)),
        offer, quote, candidate, engine: ENGINE_VERSION,
      };
      if (previous) {
        await invalidate(db, agreementId, previous);
        await db.query("UPDATE agreements SET version = $2, state = 'open', updated_at = clock_timestamp() WHERE id = $1",
          [agreementId, version]);
      } else {
        await db.query("INSERT INTO agreements (id, workspace_id, version, state) VALUES ($1, $2, 1, 'open')", [agreementId, workspace]);
      }
      await db.query("INSERT INTO revisions VALUES ($1, $2, $3)", [agreementId, version, snapshot]);
      return { entityId: agreementId, version };
    }
  }
}

export async function runCommand(pool: Pool, session: Session, request: Envelope) {
  if (session.id !== request.actorId) throw new CommandError(409, "The signed-in role changed. Reload before submitting.", "actor-changed");
  return transaction(pool, async db => {
    await db.query("SELECT id FROM workspaces WHERE id = $1 FOR UPDATE", [session.workspace_id]);
    const scope = [session.workspace_id, session.id, request.key];
    const fingerprint = digest(JSON.stringify(request.command));
    const previous = await db.query<{ fingerprint: string; result: Result }>(
      "SELECT fingerprint, result FROM command_receipts WHERE workspace_id = $1 AND actor_id = $2 AND key = $3", scope,
    );
    if (previous.rowCount) {
      if (previous.rows[0].fingerprint !== fingerprint) throw new CommandError(409, "This request key belongs to a different command.");
      return previous.rows[0].result;
    }
    const now = await serverNow(db);
    await db.query(
      `UPDATE reservations SET active = false WHERE active AND expires_at <= clock_timestamp() AND agreement_id IN
        (SELECT id FROM agreements WHERE workspace_id = $1)`, [session.workspace_id],
    );
    const result = await apply(db, session, request.command, now);
    await db.query("INSERT INTO audit_events (workspace_id, actor_id, entity_id, event, data) VALUES ($1, $2, $3, $4, $5)",
      [session.workspace_id, session.id, result.entityId ?? null, request.command.type, { version: result.version }]);
    await db.query("INSERT INTO command_receipts VALUES ($1, $2, $3, $4, $5)", [...scope, fingerprint, result]);
    return result;
  });
}
