import { expect, it } from "vitest";
import { settlementLedger } from "../src/server/settlement-ledger";
import type { Snapshot } from "../src/server/agreements";

const buyer = { role: "buyer", id: "buyer" } as const;
const snapshot = { offer: { buyerId: buyer.id, payment: { trigger: "acceptance", hours: 8 } },
  lots: [{ farmerId: "farmer" }] } as Snapshot;
const occurred_at = new Date("2026-12-09T10:00:00+05:30");
const dueAt = "2026-12-09T12:30:00.000Z";
const line = { lotId: "lot", farmerId: "farmer", grams: 5000, rejectedGrams: 0, grossPaise: 15000, chargePaise: 500, duePaise: 14500 };
const inspection = { occurred_at, data: { reference: "inspection", invoicePaise: 15000, lines: [line] } };

it("starts an acceptance deadline only on accepted delivery and changes status just after the deadline", () => {
  expect(settlementLedger(snapshot, undefined, [], buyer, "fpo", +occurred_at)[0]).toMatchObject({
    status: "awaiting-goods-acceptance", dueAt: null, amountDuePaise: null, unreceivedPaise: null,
  });
  const rejected = { ...inspection, data: { ...inspection.data, invoicePaise: 0, lines: [{ ...line, grams: 0, duePaise: 0 }] } };
  expect(settlementLedger(snapshot, rejected, [], buyer, "fpo", +occurred_at)[0]).toMatchObject({ status: "nothing-due", dueAt: null });
  expect(settlementLedger(snapshot, inspection, [], buyer, "fpo", Date.parse(dueAt))[0]).toMatchObject({ status: "due", dueAt });
  expect(settlementLedger(snapshot, inspection, [], buyer, "fpo", Date.parse(dueAt) + 1)[0]).toMatchObject({ status: "receipt-overdue", dueAt });
});
