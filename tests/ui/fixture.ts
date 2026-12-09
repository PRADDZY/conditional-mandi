import { sample } from "../../src/domain/sample";
import type { AgreementView, Board } from "../../src/server/board";
import type { Extraction } from "../../src/server/gemini";

export const now = "2026-12-09T04:00:00Z";
const seed = sample(new Date(now));
export const coordinator = { id: "coord", name: "Meera Patil", role: "coordinator", demo_key: "coordinator" } as const;
export const farmer = { id: "farmer", name: "Anita Jadhav", role: "farmer", demo_key: "A" } as const;
export const buyer = { id: "buyer", name: "Sahyadri Produce", role: "buyer", demo_key: "buyer" } as const;
export const reviewer = { id: "reviewer", name: "FPO reviewer", role: "reviewer", demo_key: "reviewer" } as const;
export const farmLot: Board["lots"][number] = {
  id: "lot-one", farmer_id: farmer.id, version: 1, state: "active", terms: seed.lots[0],
  understood_at: new Date(now), confirmed_at: new Date(now), recorded_by: coordinator.id, held_by: null,
};
const offer = { id: "offer-one", buyer_id: buyer.id, terms: { ...seed.offers[1], name: "Sahyadri contract" } };

export function workspace(actor: Board["actor"] = coordinator, overrides: Partial<Board> = {}): Board {
  return {
    actor, demo: true, workspaceName: "Nashik Growers FPO", now: new Date(now).toISOString(),
    people: [coordinator, farmer, buyer, reviewer], lots: [farmLot],
    offers: [offer], quotes: [{ id: "quote-one", terms: seed.quote }], reviews: [], agreements: [], audit: [], ...overrides,
  };
}

export function agreement(overrides: Partial<AgreementView> = {}): AgreementView {
  return {
    id: "agreement-one", version: 2, state: "open",
    offer: { ...offer.terms, id: offer.id, buyerId: buyer.id, version: 1 },
    review: { grams: 160_000, headline: { label: "Buyer invoice total", paise: 464_000 }, facts: [
      { label: "Buyer gross rate", value: { kind: "rate", value: offer.terms.rate } },
      { label: "Buyer invoice total", value: { kind: "money", value: 464_000 } },
      { label: "Payment", value: { kind: "payment", value: offer.terms.payment } },
    ] },
    carrier: seed.quote.carrier, deliveryLots: [{ id: farmLot.id, grams: 160_000 }],
    candidate: {
      grams: 160_000, invoicePaise: 464_000, chargePaise: 48_000, netPaise: 416_000,
      allocations: [{ lotId: farmLot.id, farmerId: farmer.id, grams: 160_000, grossPaise: 464_000,
        chargePaise: 48_000, netPaise: 416_000, floorPaise: 384_000 }],
    },
    ready: { status: "awaiting-approval", acceptedGrams: 0, acceptedIds: [], booking: undefined, reasons: ["approvals"] },
    fulfilment: [], payments: [], issues: [], history: [], settlement: [], ...overrides,
  };
}

const empty = { value: null, evidence: null };
export function extraction(patch: Partial<Extraction["fields"]> = {}): Extraction {
  return { fields: {
    quantityKg: empty, minimumRupees: empty, rateUnit: empty, priceBasis: empty, variety: empty, quality: empty,
    hub: empty, pickupFrom: empty, pickupUntil: empty, paymentTrigger: empty, paymentHours: empty,
    negotiable: empty, ...patch,
  }, questions: [] };
}
