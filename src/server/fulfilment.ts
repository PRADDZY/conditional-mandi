import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { amount } from "../domain/money";
import { within } from "../domain/terms";
import { readiness } from "./agreements";
import type { Agreement, Snapshot } from "./agreements";
import type { Command } from "./contracts";
import { CommandError } from "./session";
import type { Session } from "./session";

export type FulfilmentCommand = Extract<Command, { type: "handover" | "deliver" | "reportPayment" | "confirmReceipt" | "raiseIssue" | "resolveIssue" }>;
export type Delivery = {
  reference: string;
  invoicePaise: number;
  lines: { lotId: string; farmerId: string; grams: number; rejectedGrams: number; grossPaise: number; chargePaise: number; duePaise: number }[];
};

export function settlement(snapshot: Snapshot, accepted: Extract<FulfilmentCommand, { type: "deliver" }>["accepted"], reference: string): Delivery {
  const weights = new Map(accepted.map(line => [line.lotId, line.grams]));
  if (weights.size !== accepted.length || weights.size !== snapshot.candidate.allocations.length) {
    throw new CommandError(422, "Enter an accepted weight for each handed-over lot.");
  }
  const lines = snapshot.candidate.allocations.map(allocation => {
    const grams = weights.get(allocation.lotId);
    if (grams === undefined || grams > allocation.grams || grams < 0) {
      throw new CommandError(422, "Accepted weight must fit the handed-over lot.");
    }
    const grossPaise = amount(snapshot.offer.rate, grams, "down");
    return {
      lotId: allocation.lotId, farmerId: allocation.farmerId, grams, rejectedGrams: allocation.grams - grams, grossPaise,
      chargePaise: allocation.chargePaise, duePaise: Math.max(0, grossPaise - allocation.chargePaise),
    };
  });
  return { reference, lines, invoicePaise: lines.reduce((total, line) => total + line.grossPaise, 0) };
}

async function deliveryRecord(db: PoolClient, id: string, version: number) {
  const delivery = (await db.query<{ data: Delivery }>(
    "SELECT data FROM fulfilment_events WHERE agreement_id = $1 AND version = $2 AND type = 'delivery'", [id, version],
  )).rows[0];
  if (!delivery) throw new CommandError(409, "Record accepted delivery weights first.");
  return delivery.data;
}

async function closeIfSettled(db: PoolClient, agreement: Agreement) {
  const args = [agreement.id, agreement.version];
  const delivery = await deliveryRecord(db, agreement.id, agreement.version);
  const issues = await db.query("SELECT 1 FROM issues WHERE agreement_id = $1 AND version = $2 AND resolved_at IS NULL", args);
  if (issues.rowCount) return;
  const rows = (await db.query<{ payer_id: string; payee_id: string; paise: string }>(
    "SELECT payer_id, payee_id, paise FROM payments WHERE agreement_id = $1 AND version = $2 AND received_at IS NOT NULL", args,
  )).rows;
  const buyerPaid = rows.filter(row => row.payer_id === agreement.snapshot.offer.buyerId).reduce((sum, row) => sum + Number(row.paise), 0);
  if (buyerPaid !== delivery.invoicePaise) return;
  const farmers = new Set(delivery.lines.map(line => line.farmerId));
  for (const farmer of farmers) {
    const due = delivery.lines.filter(line => line.farmerId === farmer).reduce((sum, line) => sum + line.duePaise, 0);
    const paid = rows.filter(row => row.payee_id === farmer).reduce((sum, row) => sum + Number(row.paise), 0);
    if (paid !== due) return;
  }
  await db.query("UPDATE agreements SET state = 'closed', updated_at = clock_timestamp() WHERE id = $1 AND version = $2", args);
}

export async function fulfil(
  db: PoolClient, session: Session, agreement: Agreement, command: FulfilmentCommand, now: number,
) {
  const { id, version, state, snapshot } = agreement;
  const buyer = session.id === snapshot.offer.buyerId;
  const coordinator = session.role === "coordinator";
  const participant = snapshot.lots.some(lot => lot.farmerId === session.id);
  const args = [id, version];
  switch (command.type) {
    case "handover": {
      if (!coordinator) throw new CommandError(403, "Only the coordinator records handover.");
      const current = await readiness(db, agreement, session.workspace_id, now);
      if (current.status !== "ready") throw new CommandError(409, "The current shipment is not ready for pickup.");
      const occurred = session.demo ? snapshot.offer.pickupAt : new Date(now).toISOString();
      if (Date.parse(occurred) < Date.parse(snapshot.offer.pickupAt) || !within(occurred, snapshot.quote.from, snapshot.quote.until)
        || snapshot.lots.some(lot => !within(occurred, lot.from, lot.until))) {
        throw new CommandError(409, "Handover must take place inside the agreed pickup windows.");
      }
      const lots = snapshot.lots.map(lot => lot.id).sort();
      const locked = await db.query("SELECT id FROM lots WHERE id = ANY($1::uuid[]) AND state = 'active' ORDER BY id FOR UPDATE", [lots]);
      if (locked.rowCount !== lots.length) throw new CommandError(409, "Stock changed before handover.");
      await db.query("UPDATE lots SET state = 'handed_over' WHERE id = ANY($1::uuid[])", [lots]);
      await db.query("UPDATE reservations SET active = false WHERE agreement_id = $1 AND version = $2 AND active", args);
      await db.query("INSERT INTO fulfilment_events VALUES ($1, $2, 'handover', $3, $4, $5)", [
        ...args, { reference: command.reference, weighedGrams: snapshot.candidate.grams, handedOverGrams: snapshot.candidate.grams }, occurred, session.id,
      ]);
      await db.query("UPDATE agreements SET state = 'in_transit', updated_at = clock_timestamp() WHERE id = $1 AND version = $2", args);
      break;
    }
    case "deliver": {
      if (!buyer) throw new CommandError(403, "Only this buyer records delivery inspection.");
      if (state !== "in_transit") throw new CommandError(409, "Record handover before delivery.");
      const delivery = settlement(snapshot, command.accepted, command.reference);
      const occurred = session.demo ? new Date(Date.parse(snapshot.offer.pickupAt) + 2 * 60 * 60 * 1000) : new Date(now);
      await db.query("INSERT INTO fulfilment_events VALUES ($1, $2, 'delivery', $3, $4, $5)", [...args, delivery, occurred, session.id]);
      await db.query("UPDATE agreements SET state = 'settling', updated_at = clock_timestamp() WHERE id = $1 AND version = $2", args);
      const rejected = delivery.lines.reduce((grams, line) => grams + line.rejectedGrams, 0);
      if (rejected) {
        await db.query("INSERT INTO issues (id, agreement_id, version, actor_id, description) VALUES ($1, $2, $3, $4, $5)",
          [randomUUID(), ...args, session.id, `${rejected / 1000} kg rejected at delivery. Buyer holds the received stock pending custody and deduction review.`]);
      }
      break;
    }
    case "reportPayment": {
      if (state !== "settling") throw new CommandError(409, "This shipment is not open for settlement.");
      const delivery = await deliveryRecord(db, id, version);
      let due: number;
      if (buyer) {
        const receiver = await db.query("SELECT id FROM actors WHERE workspace_id = $1 AND id = $2 AND role = 'coordinator'",
          [session.workspace_id, command.payeeId]);
        if (!receiver.rowCount) throw new CommandError(403, "The buyer reports payment to the FPO.");
        const { rows } = await db.query<{ total: string }>(
          "SELECT COALESCE(SUM(paise), 0) AS total FROM payments WHERE agreement_id = $1 AND version = $2 AND payer_id = $3",
          [...args, session.id],
        );
        due = delivery.invoicePaise - Number(rows[0].total);
      } else if (coordinator) {
        const lines = delivery.lines.filter(line => line.farmerId === command.payeeId);
        if (!lines.length) throw new CommandError(403, "The farmer is outside the agreement.");
        const { rows } = await db.query<{ total: string }>(
          "SELECT COALESCE(SUM(paise), 0) AS total FROM payments WHERE agreement_id = $1 AND version = $2 AND payee_id = $3",
          [...args, command.payeeId],
        );
        due = lines.reduce((sum, line) => sum + line.duePaise, 0) - Number(rows[0].total);
      } else throw new CommandError(403, "Only the payer can report payment.");
      if (command.paise > due) throw new CommandError(422, "The payment exceeds the outstanding amount.");
      await db.query(
        "INSERT INTO payments (id, agreement_id, version, payer_id, payee_id, paise, reference) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [randomUUID(), ...args, session.id, command.payeeId, command.paise, command.reference],
      );
      break;
    }
    case "confirmReceipt": {
      if (state !== "settling") throw new CommandError(409, "This shipment is not open for settlement.");
      const updated = await db.query(
        `UPDATE payments SET received_at = clock_timestamp() WHERE agreement_id = $1 AND version = $2
         AND id = $3 AND payee_id = $4 AND received_at IS NULL`, [...args, command.paymentId, session.id],
      );
      if (!updated.rowCount) throw new CommandError(403, "Only the receiver can confirm this outstanding receipt.");
      await closeIfSettled(db, agreement);
      break;
    }
    case "raiseIssue":
      if (state !== "in_transit" && state !== "settling") throw new CommandError(409, "This shipment cannot receive a fulfilment issue.");
      if (!buyer && !coordinator && !participant && session.role !== "reviewer") throw new CommandError(403, "You are outside this agreement.");
      await db.query("INSERT INTO issues (id, agreement_id, version, actor_id, description) VALUES ($1, $2, $3, $4, $5)",
        [randomUUID(), ...args, session.id, command.description]);
      break;
    case "resolveIssue": {
      if (session.role !== "reviewer") throw new CommandError(403, "Only the FPO reviewer resolves an issue.");
      if (state !== "in_transit" && state !== "settling") throw new CommandError(409, "This shipment cannot resolve a fulfilment issue.");
      const updated = await db.query(
        `UPDATE issues SET resolved_at = clock_timestamp(), resolution = $1 WHERE agreement_id = $2
         AND version = $3 AND id = $4 AND resolved_at IS NULL`, [command.resolution, ...args, command.issueId],
      );
      if (!updated.rowCount) throw new CommandError(409, "The issue was already resolved or no longer exists.");
      if (state === "settling") await closeIfSettled(db, agreement);
      break;
    }
  }
  return { entityId: id, version };
}
