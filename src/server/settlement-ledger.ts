import type { Snapshot } from "./agreements";
import type { Session } from "./session";

export type Delivery = {
  reference: string;
  invoicePaise: number;
  lines: { lotId: string; farmerId: string; grams: number; rejectedGrams: number; grossPaise: number; chargePaise: number; duePaise: number }[];
};

export type PaymentRecord = { payer_id: string; payee_id: string; paise: string; received_at: Date | null };

export function paymentBalance(amountDuePaise: number | null, payments: PaymentRecord[]) {
  let reportedPaise = 0;
  let receivedPaise = 0;
  for (const payment of payments) {
    const amount = Number(payment.paise);
    reportedPaise += amount;
    if (payment.received_at) receivedPaise += amount;
  }
  return { amountDuePaise, reportedPaise, receivedPaise,
    unreportedPaise: amountDuePaise === null ? null : amountDuePaise - reportedPaise,
    unreceivedPaise: amountDuePaise === null ? null : amountDuePaise - receivedPaise };
}

export function farmerAmount(delivery: Delivery, farmerId: string) {
  return delivery.lines.filter(line => line.farmerId === farmerId).reduce((total, line) => total + line.duePaise, 0);
}

export function settlementLedger(snapshot: Snapshot, inspection: { occurred_at: Date; data: Delivery } | undefined,
  payments: PaymentRecord[], viewer: Pick<Session, "id" | "role">, coordinatorId: string | undefined, now: number) {
  const staff = viewer.role === "coordinator" || viewer.role === "reviewer";
  const { buyerId, payment } = snapshot.offer;
  const delivery = inspection?.data;
  // Delivery records both arrival and the inspection. Goods acceptance requires an accepted quantity.
  const triggerAt = inspection && (payment.trigger === "delivery" || inspection.data.lines.some(line => line.grams > 0))
    ? inspection.occurred_at : undefined;
  const dueAt = triggerAt ? new Date(+triggerAt + payment.hours * 3_600_000).toISOString() : null;
  const legs = [];
  if (staff || viewer.id === buyerId) legs.push({ kind: "buyer-to-fpo" as const, payeeId: coordinatorId,
    balance: paymentBalance(delivery?.invoicePaise ?? null, payments.filter(row => row.payer_id === buyerId)) });
  for (const farmerId of new Set(snapshot.lots.map(lot => lot.farmerId))) {
    if (staff || viewer.id === farmerId) legs.push({ kind: "fpo-to-farmer" as const, payeeId: farmerId,
      balance: paymentBalance(delivery ? farmerAmount(delivery, farmerId) : null, payments.filter(row => row.payee_id === farmerId)) });
  }
  return legs.map(({ kind, payeeId, balance }) => ({ kind, payeeId, ...balance, dueAt,
    status: balance.amountDuePaise === 0 ? "nothing-due" as const
      : !dueAt ? payment.trigger === "delivery" ? "awaiting-delivery" as const : "awaiting-goods-acceptance" as const
      : balance.unreceivedPaise === 0 ? "received" as const
      : now > Date.parse(dueAt) ? "receipt-overdue" as const : "due" as const,
  }));
}
