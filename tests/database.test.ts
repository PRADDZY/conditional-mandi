import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { localDatabase } from "../scripts/local-database";
import { activeAgreement, prepare, readiness, serverNow } from "../src/server/agreements";
import { board } from "../src/server/board";
import { runCommand } from "../src/server/commands";
import type { Command, Selection } from "../src/server/contracts";
import { transaction } from "../src/server/database";
import { migrate } from "../scripts/migrations";
import { createDemo, sessionFor } from "../src/server/session";
import type { Actor, Session } from "../src/server/session";
import type { OfferTerms } from "../src/domain/terms";

let database: Awaited<ReturnType<typeof localDatabase>>;
let coordinator: Session;
let people: Record<string, Session>;
let selection: Selection;

const send = (actor: Session, command: Command, key = randomUUID()) =>
  runCommand(database.pool, actor, { actorId: actor.id, key, command });

async function publish(current = selection) {
  const preview = await transaction(database.pool, async db => prepare(db, coordinator, current, await serverNow(db)));
  return (await send(coordinator, { type: "publish", selection: current, fingerprint: preview.fingerprint })).entityId!;
}

async function state(agreementId: string, version = 1) {
  return transaction(database.pool, async db =>
    readiness(db, await activeAgreement(db, coordinator.workspace_id, agreementId, version), coordinator.workspace_id, await serverNow(db)));
}

beforeAll(async () => {
  database = await localDatabase();
  await migrate(database.pool);
  await migrate(database.pool);
});

afterAll(async () => {
  await database?.stop();
});

beforeEach(async () => {
  coordinator = (await sessionFor(database.pool, await createDemo(database.pool)))!;
  const peopleResult = await database.pool.query<Actor>("SELECT * FROM actors WHERE workspace_id = $1", [coordinator.workspace_id]);
  people = Object.fromEntries(peopleResult.rows.map(actor => [actor.demo_key, { ...coordinator, ...actor }]));
  const offers = await database.pool.query<{ id: string }>("SELECT id FROM offers WHERE workspace_id = $1 AND terms->'rate'->>'rupees' = '29'", [coordinator.workspace_id]);
  const quotes = await database.pool.query<{ id: string }>("SELECT id FROM quotes WHERE workspace_id = $1", [coordinator.workspace_id]);
  const lots = await database.pool.query<{ id: string }>("SELECT id FROM lots WHERE workspace_id = $1 AND state = 'active'", [coordinator.workspace_id]);
  selection = { offerId: offers.rows[0].id, quoteId: quotes.rows[0].id, lotIds: lots.rows.map(row => row.id) };
});

describe("agreement commands on PostgreSQL", () => {
  it("requires all approvals and a booking, and immediately blocks a cancelled booking", async () => {
    const agreementId = await publish();
    expect(await state(agreementId)).toMatchObject({ status: "awaiting-approval", acceptedGrams: 0 });
    await expect(send(coordinator, { type: "book", agreementId, version: 1, reference: "T-001" })).rejects.toMatchObject({ status: 409 });
    for (const farmer of ["A", "B", "C", "D", "buyer"]) await send(people[farmer], { type: "accept", agreementId, version: 1 });
    expect(await state(agreementId)).toMatchObject({ status: "awaiting-booking", acceptedGrams: 520_000 });
    await send(coordinator, { type: "book", agreementId, version: 1, reference: "T-001" });
    expect(await state(agreementId)).toMatchObject({ status: "ready" });
    await send(coordinator, { type: "cancelBooking", agreementId, version: 1 });
    expect(await state(agreementId)).toMatchObject({ status: "awaiting-booking", acceptedGrams: 520_000 });
  });

  it("resolves competing acceptance requests and exact retries atomically", async () => {
    const first = await publish();
    const second = await publish();
    const key = randomUUID();
    const command = { type: "accept" as const, agreementId: first, version: 1 };
    const jobs = await Promise.allSettled([
      send(people.A, command, key),
      send(people.A, { ...command, agreementId: second }),
      send(people.A, command, key),
    ]);
    expect(jobs[0].status).toBe(jobs[2].status);
    expect(jobs[1].status).not.toBe(jobs[0].status);
    const holds = await database.pool.query("SELECT * FROM reservations WHERE agreement_id IN ($1, $2) AND active", [first, second]);
    expect(holds.rowCount).toBe(1);
    const events = await database.pool.query("SELECT * FROM audit_events WHERE workspace_id = $1 AND event = 'accept'", [coordinator.workspace_id]);
    expect(events.rowCount).toBe(1);
  });

  it("rolls back the approval and reservation if the audit write fails", async () => {
    const agreementId = await publish();
    await database.pool.query(`ALTER TABLE audit_events ADD CONSTRAINT test_reject_accept CHECK
      (event <> 'accept' OR workspace_id <> '${coordinator.workspace_id}'::uuid)`);
    try {
      await expect(send(people.A, { type: "accept", agreementId, version: 1 })).rejects.toMatchObject({ code: "23514" });
      expect((await state(agreementId)).acceptedGrams).toBe(0);
      expect((await database.pool.query("SELECT * FROM acceptances WHERE agreement_id = $1", [agreementId])).rowCount).toBe(0);
    } finally {
      await database.pool.query("ALTER TABLE audit_events DROP CONSTRAINT test_reject_accept");
    }
  });

  it("keeps previews read-only and supersedes all holds on actual withdrawal", async () => {
    const agreementId = await publish();
    await send(people.A, { type: "accept", agreementId, version: 1 });
    await transaction(database.pool, async db => prepare(db, coordinator, { ...selection, agreementId, version: 1 }, await serverNow(db)));
    expect((await state(agreementId)).acceptedGrams).toBe(160_000);
    const lot = (await database.pool.query<{ id: string }>("SELECT id FROM lots WHERE farmer_id = $1", [people.C.id])).rows[0];
    await expect(send(people.A, { type: "withdrawLot", lotId: lot.id, version: 1 })).rejects.toMatchObject({ status: 403 });
    await send(people.C, { type: "withdrawLot", lotId: lot.id, version: 1 });
    expect(await state(agreementId)).toMatchObject({ status: "invalid", acceptedGrams: 0 });
    await expect(send(people.B, { type: "accept", agreementId, version: 1 })).rejects.toMatchObject({ status: 409 });
  });

  it("uses server expiry and denies cross-workspace and mismatched-actor requests", async () => {
    const agreementId = await publish();
    await send(people.A, { type: "accept", agreementId, version: 1 });
    await database.pool.query("UPDATE reservations SET expires_at = clock_timestamp() WHERE agreement_id = $1", [agreementId]);
    expect((await state(agreementId)).acceptedGrams).toBe(0);
    const external = (await sessionFor(database.pool, await createDemo(database.pool)))!;
    await expect(send(external, { type: "accept", agreementId, version: 1 })).rejects.toMatchObject({ status: 404 });
    await expect(runCommand(database.pool, people.A, { actorId: people.B.id, key: randomUUID(),
      command: { type: "accept", agreementId, version: 1 } })).rejects.toMatchObject({ status: 409 });
  });

  it("projects aggregate terms to the buyer and individual terms to each farmer", async () => {
    await publish();
    const buyer = await board(database.pool, people.buyer);
    expect(buyer.lots).toEqual([]);
    expect(buyer.agreements[0].candidate.allocations).toEqual([]);
    expect(JSON.stringify(buyer)).not.toContain("floorPaise");
    const farmer = await board(database.pool, people.B);
    expect(farmer.lots.map(lot => lot.farmer_id)).toEqual([people.B.id]);
    expect(farmer.agreements[0].candidate.allocations).toHaveLength(1);
    expect(farmer.agreements[0].candidate.allocations[0].floorPaise).toBe(364_000);
  });

  it("retains each revision's quoted units and resets consent with the new snapshot", async () => {
    const { rows: [original] } = await database.pool.query<{ terms: OfferTerms }>(
      "SELECT terms FROM offers WHERE id = $1", [selection.offerId],
    );
    const offer = await send(people.buyer, { type: "addOffer", buyerId: people.buyer.id, terms: {
      ...original.terms, name: "Sahyadri wholesale contract", rate: { rupees: "2900", unit: "quintal" },
    } });
    const agreementId = await publish({ ...selection, offerId: offer.entityId! });
    await send(people.buyer, { type: "accept", agreementId, version: 1 });
    await send(people.A, { type: "accept", agreementId, version: 1 });
    await publish({ ...selection, agreementId, version: 1 });
    const projection = await board(database.pool, people.buyer);
    const revised = projection.agreements[0];
    expect(revised.version).toBe(2);
    expect(revised.ready).toMatchObject({ acceptedIds: [], acceptedGrams: 0 });
    expect(revised.review.headline).toEqual({ label: "Buyer invoice total", paise: 1_508_000 });
    expect(revised.history.map(row => row.rate)).toEqual([{ rupees: "29", unit: "kg" }, { rupees: "2900", unit: "quintal" }]);
    expect(revised.history[0].changes).toContainEqual({
      label: "Buyer gross rate", before: { kind: "rate", value: { rupees: "2900", unit: "quintal" } },
      after: { kind: "rate", value: { rupees: "29", unit: "kg" } },
    });
    expect(JSON.stringify(projection)).not.toMatch(/floorPaise|Your minimum net proceeds/);
    await expect(send(people.buyer, { type: "accept", agreementId, version: 1 })).rejects.toMatchObject({ status: 409 });
  });

  it("records rejected delivery as an open issue and prevents stock resurrection", async () => {
    const agreementId = await publish();
    const context = { agreementId, version: 1 };
    for (const farmer of ["A", "B", "C", "D", "buyer"]) await send(people[farmer], { type: "accept", ...context });
    await expect(send(coordinator, { type: "handover", ...context, reference: "weigh-slip" })).rejects.toMatchObject({ status: 409 });
    await send(coordinator, { type: "book", ...context, reference: "booking-1" });
    await send(coordinator, { type: "handover", ...context, reference: "weigh-slip" });
    const buyer = await board(database.pool, people.buyer);
    expect(buyer.agreements[0].settlement).toEqual([expect.objectContaining({ kind: "buyer-to-fpo", dueAt: null,
      amountDuePaise: null, status: "awaiting-delivery" })]);
    const accepted = buyer.agreements[0].deliveryLots.map(lot => ({ lotId: lot.id, grams: lot.grams }));
    accepted[0].grams -= 1000;
    await expect(send(people.A, { type: "withdrawLot", lotId: accepted[0].lotId, version: 1 })).rejects.toBeDefined();
    await send(people.buyer, { type: "deliver", ...context, reference: "inspection", accepted });
    const view = (await board(database.pool, coordinator)).agreements[0];
    expect(view.state).toBe("settling");
    expect(view.issues[0]).toMatchObject({ description: expect.stringContaining("1 kg rejected"), resolved_at: null });
    expect(view.fulfilment.find(event => event.type === "delivery")?.data.invoicePaise).toBe(1_505_100);
    expect(view.candidate.invoicePaise).toBe(1_508_000);
    await database.pool.query("UPDATE fulfilment_events SET occurred_at = $2 WHERE agreement_id = $1 AND type = 'delivery'",
      [agreementId, "2026-11-01T10:00:00+05:30"]);
    await send(people.buyer, { type: "reportPayment", ...context, payeeId: coordinator.id, paise: 1_000_000, reference: "bank" });
    const afterReport = (await board(database.pool, coordinator)).agreements[0];
    const report = afterReport.payments[0];
    expect(report.received_at).toBeNull();
    expect(afterReport.settlement[0]).toMatchObject({ dueAt: "2026-11-01T12:30:00.000Z", status: "receipt-overdue",
      amountDuePaise: 1_505_100, reportedPaise: 1_000_000, receivedPaise: 0, unreportedPaise: 505_100, unreceivedPaise: 1_505_100 });
    await expect(send(people.buyer, { type: "confirmReceipt", ...context, paymentId: report.id })).rejects.toMatchObject({ status: 403 });
    await send(coordinator, { type: "confirmReceipt", ...context, paymentId: report.id });
    expect((await board(database.pool, people.buyer)).agreements[0].settlement).toEqual([expect.objectContaining({
      receivedPaise: 1_000_000, unreceivedPaise: 505_100, status: "receipt-overdue",
    })]);
    const own = (await board(database.pool, people.A)).agreements[0];
    expect(own.settlement).toEqual([expect.objectContaining({ kind: "fpo-to-farmer", payeeId: people.A.id, receivedPaise: 0 })]);
    expect(own.payments).toEqual([]);
  });

  it("reconciles both payment legs only after receipt and resolves issues with reviewer authority", async () => {
    const agreementId = await publish();
    const context = { agreementId, version: 1 };
    for (const farmer of ["A", "B", "C", "D", "buyer"]) await send(people[farmer], { type: "accept", ...context });
    await send(coordinator, { type: "book", ...context, reference: "booking" });
    await send(coordinator, { type: "handover", ...context, reference: "weigh-slip" });
    const buyer = await board(database.pool, people.buyer);
    const accepted = buyer.agreements[0].deliveryLots.map(lot => ({ lotId: lot.id, grams: lot.grams }));
    await expect(send(people.buyer, { type: "deliver", ...context, reference: "inspection", accepted: accepted.slice(1) }))
      .rejects.toMatchObject({ status: 422 });
    await send(people.buyer, { type: "deliver", ...context, reference: "inspection", accepted });
    await send(people.B, { type: "raiseIssue", ...context, description: "Payment reference clarification requested." });
    const buyerPayment = { type: "reportPayment" as const, ...context, payeeId: coordinator.id, paise: 1_508_000, reference: "bank" };
    await expect(send(people.buyer, { ...buyerPayment, paise: buyerPayment.paise + 1 })).rejects.toMatchObject({ status: 422 });
    await send(people.buyer, buyerPayment);
    const first = (await board(database.pool, coordinator)).agreements[0];
    await send(coordinator, { type: "confirmReceipt", ...context, paymentId: first.payments[0].id });
    for (const allocation of first.candidate.allocations) {
      await send(coordinator, { type: "reportPayment", ...context, payeeId: allocation.farmerId,
        paise: allocation.netPaise, reference: "payout" });
      const person = Object.values(people).find(actor => actor.id === allocation.farmerId)!;
      const payment = (await board(database.pool, person)).agreements[0].payments[0];
      await send(person, { type: "confirmReceipt", ...context, paymentId: payment.id });
    }
    const open = (await board(database.pool, coordinator)).agreements[0];
    expect(open.state).toBe("settling");
    expect(open.settlement).toHaveLength(5);
    expect(open.settlement.every(leg => leg.status === "received" && leg.unreceivedPaise === 0)).toBe(true);
    const close = { type: "resolveIssue" as const, ...context, issueId: open.issues[0].id, resolution: "Reviewed payment references with both parties." };
    await expect(send(coordinator, close)).rejects.toMatchObject({ status: 403 });
    await send(people.reviewer, close);
    expect((await state(agreementId)).status).toBe("closed");
  });
});
