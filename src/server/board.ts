import type { Pool } from "pg";
import type { Allocation } from "../domain/engine";
import { readiness, serverNow } from "./agreements";
import type { Agreement, LotRow, OfferRow, QuoteRow, Review } from "./agreements";
import { transaction } from "./database";
import type { Actor, Session } from "./session";
import { commercialReview, revisionHistory } from "./agreement-review";
import type { RevisionRow } from "./agreement-review";
import { settlementLedger } from "./settlement-ledger";
import type { Delivery, PaymentRecord } from "./settlement-ledger";

type DeliveryLine = Delivery["lines"][number];
export type PaymentRow = PaymentRecord & { id: string; reference: string; reported_at: Date };
export type Issue = {
  id: string; actor_id: string; description: string; created_at: Date; resolved_at: Date | null; resolution: string | null;
};
type FulfilmentRow = { occurred_at: Date } & ({ type: "delivery"; data: Delivery }
  | { type: "handover"; data: { reference: string; weighedGrams: number; handedOverGrams: number } });
type LotView = LotRow & { held_by: string | null };
type Event = { id: string; actor_id: string; entity_id: string | null; event: string; data: { version?: number }; created_at: Date };

export async function board(pool: Pool, session: Session) {
  return transaction(pool, async db => {
    await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const workspace = session.workspace_id;
    const now = await serverNow(db);
    const staff = session.role === "coordinator" || session.role === "reviewer";
    const members = (await db.query<Actor>(`SELECT * FROM actors WHERE workspace_id = $1 ORDER BY name`, [workspace])).rows;
    const coordinatorId = members.find(member => member.role === "coordinator")?.id;
    const people = members.filter(actor => staff || session.demo || actor.id === session.id || actor.role === "coordinator"
      || (session.role === "buyer" && actor.role === "reviewer"))
      .map(({ id, role, name, demo_key }) => ({ id, role, name, demo_key: session.demo ? demo_key : null }));
    const lots = session.role === "buyer" ? [] : (await db.query<LotView>(
      `SELECT l.id, l.farmer_id, l.version, l.state, v.terms, v.understood_at, v.confirmed_at, v.recorded_by, h.agreement_id AS held_by
       FROM lots l JOIN lot_versions v ON (l.id, l.version) = (v.lot_id, v.version)
       LEFT JOIN reservations h ON h.lot_id = l.id AND h.active AND h.expires_at > clock_timestamp()
       WHERE l.workspace_id = $1 AND ($2::boolean OR l.farmer_id = $3)
       ORDER BY l.id`, [workspace, staff, session.id],
    )).rows;
    const offers = (await db.query<OfferRow>(
      "SELECT id, buyer_id, terms FROM offers WHERE workspace_id = $1 AND ($2 <> 'buyer' OR buyer_id = $3) ORDER BY terms->>'name'",
      [workspace, session.role, session.id],
    )).rows;
    const quotes = session.role === "coordinator" ? (await db.query<QuoteRow>(
      "SELECT id, terms FROM quotes WHERE workspace_id = $1 ORDER BY terms->>'carrier'", [workspace],
    )).rows : [];
    const reviews = staff || session.role === "buyer" ? (await db.query<Review>(
      "SELECT * FROM buyer_reviews WHERE workspace_id = $1 AND ($2::boolean OR buyer_id = $3)", [workspace, staff, session.id],
    )).rows.map(review => ({ ...review, expired: +review.expires_at <= now })) : [];
    const records = (await db.query<Agreement>(
      `SELECT a.id, a.version, a.state, r.snapshot FROM agreements a JOIN revisions r
      ON (a.id, a.version) = (r.agreement_id, r.version)
      WHERE a.workspace_id = $1 ORDER BY a.updated_at DESC LIMIT 30`, [workspace],
    )).rows.filter(({ snapshot }) => staff || session.role === "buyer"
      ? staff || snapshot.offer.buyerId === session.id : snapshot.lots.some(lot => lot.farmerId === session.id));
    const agreements = [];
    for (const record of records) {
      const { id, version, state, snapshot } = record;
      const scope = [id, version];
      const ready = await readiness(db, record, workspace, now);
      const visible = (allocation: Allocation | DeliveryLine) => staff || allocation.farmerId === session.id;
      const events = (await db.query<FulfilmentRow>(
        "SELECT type, occurred_at, data FROM fulfilment_events WHERE agreement_id = $1 AND version = $2 ORDER BY occurred_at", scope,
      )).rows;
      const fulfilment = events.map(event => event.type === "delivery"
        ? { ...event, data: { ...event.data, lines: event.data.lines.filter(visible) } } : event);
      const paymentRows = (await db.query<PaymentRow>(
        "SELECT * FROM payments WHERE agreement_id = $1 AND version = $2 ORDER BY reported_at", scope,
      )).rows;
      const payments = paymentRows.filter(row => staff || row.payer_id === session.id || row.payee_id === session.id);
      const issues = (await db.query<Issue>(
        "SELECT * FROM issues WHERE agreement_id = $1 AND version = $2 ORDER BY created_at", scope,
      )).rows.filter(row => staff || row.actor_id === session.id);
      const revisions = (await db.query<RevisionRow>(
        `SELECT version, snapshot
         FROM revisions WHERE agreement_id = $1 AND ($2 OR snapshot->'lots' @> $3::jsonb
          OR snapshot->'offer'->>'buyerId' = $4) ORDER BY version DESC`,
        [id, staff, JSON.stringify([{ farmerId: session.id }]), session.id],
      )).rows;
      const candidate = snapshot.candidate;
      agreements.push({
        id, version, state, offer: snapshot.offer,
        review: commercialReview(snapshot, session),
        carrier: snapshot.quote.carrier,
        deliveryLots: (staff || session.role === "buyer" ? snapshot.lots : snapshot.lots.filter(lot => lot.farmerId === session.id))
          .map(lot => ({ id: lot.id, grams: lot.grams })),
        candidate: { grams: candidate.grams, invoicePaise: candidate.invoicePaise, chargePaise: candidate.chargePaise,
          netPaise: candidate.netPaise, allocations: candidate.allocations.filter(visible) },
        ready: { ...ready, acceptedIds: staff ? ready.acceptedIds : ready.acceptedIds.filter(id => id === session.id) },
        fulfilment, payments, issues, history: revisionHistory(revisions, session),
        settlement: settlementLedger(snapshot, events.find(event => event.type === "delivery"), paymentRows, session, coordinatorId, now),
      });
    }
    const audit = (await db.query<Event>(
      `SELECT id, actor_id, entity_id, event, data, created_at FROM audit_events
       WHERE workspace_id = $1 AND ($2 OR actor_id = $3) ORDER BY id DESC LIMIT 40`, [workspace, staff, session.id],
    )).rows;
    return {
      actor: { id: session.id, name: session.name, role: session.role, demo_key: session.demo_key },
      demo: session.demo, workspaceName: session.workspace_name, now: new Date(now).toISOString(),
      people, lots, offers, quotes, reviews, agreements, audit,
    };
  });
}

export type Board = Awaited<ReturnType<typeof board>>;
export type AgreementView = Board["agreements"][number];
