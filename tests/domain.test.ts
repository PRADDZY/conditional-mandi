import { describe, expect, it } from "vitest";
import { evaluate, search } from "../src/domain/engine";
import { allocate, amount, netRatePaise } from "../src/domain/money";
import { sample } from "../src/domain/sample";
import { lotTerms, offerTerms, quoteRate, quoteTerms, within } from "../src/domain/terms";

const now = new Date("2026-12-09T04:00:00Z");
const seed = sample(now);
const lots = seed.lots.map((lot, index) => ({ ...lot, id: "ABCDE"[index], farmerId: "ABCDE"[index], version: 1 }));
const offers = seed.offers.map((offer, index) => ({ ...offer, id: String(index), buyerId: "buyer", version: 1 }));
const quote = { ...seed.quote, id: "freight", version: 1 };
const match = (indices: number[], offer: number) => search(indices.map(index => lots[index]), offers[offer], quote, +now);

describe("the onion shipment", () => {
  it("separates compatible stock from the minimum viable shipment", () => {
    const result = match([0, 1, 2, 3], 0);
    expect(result).toMatchObject({ status: "infeasible", reportedGrams: 520_000, compatibleGrams: 380_000, searched: 15 });
    expect(result.candidate).toMatchObject({ invoicePaise: 1_456_000, chargePaise: 156_000, netPaise: 1_300_000 });
    expect(result.blockers).toEqual([{ code: "farmer-floor", difference: 14_000, lotId: "B" }]);
    expect(result.repairRate).toEqual(quoteRate("29.00"));
  });
  it("recalculates both quantity and payout when C withdraws", () => {
    expect(match([0, 1, 2, 3], 1).candidate).toMatchObject({
      invoicePaise: 1_508_000, chargePaise: 156_000, netPaise: 1_352_000, blockers: [],
    });
    const result = match([0, 1, 3], 1);
    expect(result.blockers).toEqual([
      { code: "minimum", difference: 100_000 }, { code: "farmer-floor", difference: 8_400, lotId: "B" },
    ]);
    expect(result.candidate).toMatchObject({ grams: 400_000, netPaise: 1_016_000 });
  });
  it("requires both the replacement and the revised rate", () => {
    expect(match([0, 1, 3, 4], 1)).toMatchObject({ status: "infeasible", repairRate: quoteRate("29.08") });
    expect(match([0, 1, 3, 4], 2)).toMatchObject({
      status: "feasible",
      candidate: { invoicePaise: 1_454_000, chargePaise: 154_000, netPaise: 1_300_000 },
    });
  });
});

describe("exact economics", () => {
  it("keeps unit conversions and asymmetric rounding exact", () => {
    expect(amount(quoteRate("2908", "quintal"), 140_000, "down")).toBe(407_120);
    expect(amount(quoteRate("29.08"), 140_000, "down")).toBe(407_120);
    expect(amount(quoteRate("26"), 1, "up")).toBe(3);
    expect(amount(quoteRate("26"), 1, "down")).toBe(2);
    expect(netRatePaise(259_999, 100_000)).toBe(2599);
  });
  it("breaks remainder ties by stable lot id and conserves every paise", () => {
    const inputs = [{ id: "B", grams: 3 }, { id: "A", grams: 3 }, { id: "C", grams: 3 }];
    expect(allocate(10, inputs)).toEqual([3, 4, 3]);
    expect(allocate(10, inputs.slice().reverse())).toEqual([3, 4, 3]);
    expect(allocate(2, [{ id: "light", grams: 1 }, { id: "heavy", grams: 3 }])).toEqual([0, 2]);
  });
  it("rejects 2599.99 for a 100 kg floor of ₹26/kg", () => {
    const lot = { ...lots[3], minimum: quoteRate("26") };
    const offer = { ...offers[1], minGrams: 100_000, rate: quoteRate("26") };
    const candidate = evaluate([lot], offer, { ...quote, fixedPaise: 1, handling: quoteRate("0") }, +now);
    expect(candidate?.blockers).toEqual([{ code: "farmer-floor", difference: 1, lotId: "D" }]);
  });
});

describe("scope and constraints", () => {
  it("reports missing facts and a scope above the supported bound", () => {
    expect(search(lots, undefined, quote, +now).status).toBe("needs-information");
    expect(search(Array.from({ length: 16 }, () => lots[0]), offers[0], quote, +now).blockers).toEqual([{ code: "scope" }]);
    expect(lotTerms.safeParse({ ...lots[0], quality: "" }).success).toBe(false);
    expect(quoteTerms.safeParse({ ...quote, fixedPaise: undefined }).success).toBe(false);
    expect(offerTerms.safeParse({ ...offers[0], maxGrams: 10 }).success).toBe(false);
  });
  it("keeps incomplete search separate from a proof", () => {
    expect(search(lots, offers[0], quote, +now, { maxSubsets: 1 }).status).toBe("incomplete");
    const offer = { ...offers[1], minGrams: 100_000, rate: quoteRate("35") };
    expect(search(lots, offer, quote, +now, { maxSubsets: 1 }).status).toBe("feasible-ranking-incomplete");
  });
  it("checks each hard condition, including quote expiry", () => {
    const lot = { ...lots[0], quality: "different", variety: "other", hub: "elsewhere",
      until: now.toISOString(), payment: { trigger: "acceptance" as const, hours: 1 } };
    const candidate = evaluate([lot], offers[0], { ...quote, expiresAt: now.toISOString() }, +now);
    expect(candidate?.blockers.map(block => block.code)).toEqual(["minimum", "farmer-floor", "expired", "quality", "hub", "pickup", "payment"]);
  });
  it("never selects an unapproved part of a lot", () => {
    const result = search([lots[0]], { ...offers[1], minGrams: 80_000, maxGrams: 80_000 }, quote, +now);
    expect(result.status).toBe("infeasible");
    expect(result.compatibleGrams).toBe(0);
  });
  it("checks quote location, expiry and valid pickup windows independently", () => {
    const wrongHub = { ...quote, hub: "Other hub", expiresAt: now.toISOString(), until: now.toISOString() };
    expect(search(lots, offers[1], wrongHub, +now).blockers.map(blocker => blocker.code)).toEqual(["hub", "pickup", "expired"]);
    expect(within(quote.until, quote.from, quote.until)).toBe(true);
    expect(evaluate([], offers[1], quote, +now)).toBeUndefined();
  });
  it("prefers preserving participating farmers over a heavier alternative", () => {
    const offer = { ...offers[1], minGrams: 100_000, maxGrams: 160_000, rate: quoteRate("40") };
    const result = search([lots[0], lots[1]], offer, quote, +now, { preserve: ["B"] });
    expect(result.candidate?.allocations[0].lotId).toBe("B");
    expect(result.alternatives[0].allocations[0].lotId).toBe("A");
  });
});
