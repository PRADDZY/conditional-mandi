import type { PoolClient } from "pg";
import { ENGINE_VERSION, evaluate, search } from "../domain/engine";
import type { Candidate, SearchResult } from "../domain/engine";
import type { Lot, LotTerms, Offer, OfferTerms, Quote, QuoteTerms } from "../domain/terms";
import type { Selection } from "./contracts";
import { CommandError, digest } from "./session";
import type { Session } from "./session";

export type LotRow = {
  id: string; farmer_id: string; version: number;
  state: "draft" | "active" | "withdrawn" | "handed_over";
  terms: LotTerms; understood_at: Date | null; confirmed_at: Date | null; recorded_by: string;
};
export type OfferRow = { id: string; buyer_id: string; terms: OfferTerms };
export type QuoteRow = { id: string; terms: QuoteTerms };
export type Snapshot = { lots: Lot[]; offer: Offer; quote: Quote; candidate: Candidate; engine: string };
export type Agreement = {
  id: string; version: number; state: "open" | "invalid" | "in_transit" | "settling" | "closed"; snapshot: Snapshot;
};
export type Booking = { reference: string; confirmed_at: Date; cancelled_at: Date | null };
export type Review = {
  buyer_id: string; status: "submitted" | "reviewed" | "rejected"; evidence: string; scope: string;
  reviewer_id: string | null; reviewed_at: Date | null; expires_at: Date;
};
export type Readiness = {
  status: "awaiting-approval" | "awaiting-booking" | "blocked" | "ready" | Agreement["state"];
  reasons: string[];
  acceptedGrams: number;
  acceptedIds: string[];
  booking: Booking | undefined;
};

export async function activeAgreement(db: PoolClient, workspaceId: string, agreementId: string, version: number) {
  const result = await db.query<Agreement>(
    `SELECT a.id, a.version, a.state, r.snapshot FROM agreements a JOIN revisions r
       ON (a.id, a.version) = (r.agreement_id, r.version) WHERE a.workspace_id = $1 AND a.id = $2`,
    [workspaceId, agreementId],
  );
  const agreement = result.rows[0];
  if (!agreement) throw new CommandError(404, "Proposal not found.");
  if (agreement.version !== version) throw new CommandError(409, "The proposal changed. Review its current version.");
  return agreement;
}

export async function serverNow(db: PoolClient): Promise<number> {
  const result = await db.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  return +result.rows[0].now;
}

export async function prepare(db: PoolClient, session: Session, selection: Selection, now: number) {
  if (session.role !== "coordinator") throw new CommandError(403, "Only a coordinator can compare proposals.");
  const previous = selection.agreementId
    ? await activeAgreement(db, session.workspace_id, selection.agreementId, selection.version!)
    : undefined;
  if (previous && previous.state !== "open" && previous.state !== "invalid") {
    throw new CommandError(409, "A shipment already handed over cannot be revised.");
  }
  const scopeIds = [...new Set(selection.lotIds)].sort();
  const lotsResult = await db.query<LotRow>(
    `SELECT l.*, v.terms FROM lots l JOIN lot_versions v ON (l.id, l.version) = (v.lot_id, v.version)
      WHERE l.workspace_id = $1 AND l.id = ANY($2::uuid[]) AND l.state = 'active'
      AND NOT EXISTS (
        SELECT 1 FROM reservations h WHERE h.lot_id = l.id AND h.active AND h.expires_at > clock_timestamp()
        AND h.agreement_id IS DISTINCT FROM $3
      ) ORDER BY l.id`,
    [session.workspace_id, scopeIds, selection.agreementId ?? null],
  );
  if (lotsResult.rows.length !== scopeIds.length) throw new CommandError(409, "A selected lot is no longer available. Review the scope.");
  const lots: Lot[] = lotsResult.rows.map(row => ({ ...row.terms, id: row.id, farmerId: row.farmer_id, version: row.version }));
  const offerRow = (await db.query<OfferRow>("SELECT * FROM offers WHERE id = $1 AND workspace_id = $2", [selection.offerId, session.workspace_id])).rows[0];
  const quoteRow = (await db.query<QuoteRow>("SELECT * FROM quotes WHERE id = $1 AND workspace_id = $2", [selection.quoteId, session.workspace_id])).rows[0];
  if (!offerRow || !quoteRow) throw new CommandError(404, "Select a buyer offer and freight quote in this workspace.");
  const offer: Offer = { ...offerRow.terms, id: offerRow.id, buyerId: offerRow.buyer_id, version: 1 };
  const quote: Quote = { ...quoteRow.terms, id: quoteRow.id, version: 1 };
  const result = search(lots, offer, quote, now, { preserve: previous?.snapshot.lots.map(lot => lot.farmerId) });
  const selected = selection.exactLotIds ? new Set(selection.exactLotIds) : undefined;
  if (selected) {
    const exact = lots.filter(lot => selected.has(lot.id));
    if (exact.length !== selected.size) throw new CommandError(409, "The alternative is outside the selected scope.");
    const candidate = evaluate(exact, offer, quote, now)!;
    result.candidate = candidate;
    result.blockers = candidate.blockers;
    result.status = candidate.blockers.length ? "infeasible" : "feasible";
    result.compatibleGrams = candidate.blockers.every(blocker => blocker.code === "minimum") ? candidate.grams : 0;
  }
  const fingerprint = digest(JSON.stringify({ previous: previous?.version, lots, offer, quote, result, engine: ENGINE_VERSION }));
  return { result, lots, offer, quote, fingerprint };
}

export async function readiness(db: PoolClient, agreement: Agreement, workspaceId: string, now: number): Promise<Readiness> {
  const { id, version, state, snapshot } = agreement;
  const approvals = await db.query<{ actor_id: string }>(
    "SELECT actor_id FROM acceptances WHERE agreement_id = $1 AND version = $2", [id, version],
  );
  const booking = (await db.query<Booking>(
    "SELECT reference, confirmed_at, cancelled_at FROM bookings WHERE agreement_id = $1 AND version = $2", [id, version],
  )).rows[0];
  const acceptedIds = approvals.rows.map(row => row.actor_id);
  const reservations = await db.query<{ lot_id: string }>(
    "SELECT lot_id FROM reservations WHERE agreement_id = $1 AND version = $2 AND active AND expires_at > clock_timestamp()",
    [id, version],
  );
  const held = new Set(reservations.rows.map(row => row.lot_id));
  const acceptedGrams = state === "open"
    ? snapshot.lots.filter(lot => held.has(lot.id) && acceptedIds.includes(lot.farmerId)).reduce((sum, lot) => sum + lot.grams, 0)
    : state === "invalid" ? 0 : snapshot.candidate.grams;
  const result = { acceptedGrams, acceptedIds, booking, reasons: [] };
  if (state !== "open") return { ...result, status: state };
  const checked = evaluate(snapshot.lots, snapshot.offer, snapshot.quote, now);
  if (!checked || checked.blockers.length) return { ...result, status: "blocked", reasons: checked?.blockers.map(block => block.code) ?? ["missing"] };
  const review = (await db.query<Review>("SELECT * FROM buyer_reviews WHERE workspace_id = $1 AND buyer_id = $2",
    [workspaceId, snapshot.offer.buyerId])).rows[0];
  if (review?.status !== "reviewed" || +review.expires_at <= now) return { ...result, status: "blocked", reasons: ["buyer-review"] };
  if (!acceptedIds.includes(snapshot.offer.buyerId) || acceptedGrams !== snapshot.candidate.grams) {
    return { ...result, status: "awaiting-approval", reasons: ["approvals"] };
  }
  if (!booking || booking.cancelled_at) return { ...result, status: "awaiting-booking", reasons: ["booking"] };
  return { ...result, status: "ready" };
}

export type Preview = { result: SearchResult; fingerprint: string };
