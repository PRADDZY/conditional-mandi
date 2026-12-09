import { allocate, amount } from "./money";
import { quoteRate, within } from "./terms";
import type { Lot, Offer, Quote, Rate } from "./terms";

export const MAX_LOTS = 15;
export const ENGINE_VERSION = "1";

export type BlockerCode = "minimum" | "maximum" | "capacity" | "farmer-floor"
  | "quality" | "hub" | "pickup" | "payment" | "expired" | "scope" | "missing";

export type Blocker = { code: BlockerCode; lotId?: string; difference?: number };
export type Allocation = {
  lotId: string;
  farmerId: string;
  grams: number;
  grossPaise: number;
  chargePaise: number;
  netPaise: number;
  floorPaise: number;
};
export type Candidate = {
  grams: number;
  invoicePaise: number;
  chargePaise: number;
  netPaise: number;
  allocations: Allocation[];
  blockers: Blocker[];
};
export type SearchResult = {
  status: "feasible" | "infeasible" | "needs-information" | "incomplete" | "feasible-ranking-incomplete";
  reportedGrams: number;
  compatibleGrams: number;
  candidate?: Candidate;
  compatible?: Candidate;
  alternatives: Candidate[];
  searched: number;
  blockers: Blocker[];
  repairRate?: Rate;
};

function lotConditions(lot: Lot, offer: Offer, now: number): Blocker[] {
  const blockers: Blocker[] = [];
  if (lot.variety !== offer.variety || lot.quality !== offer.quality) blockers.push({ code: "quality", lotId: lot.id });
  if (lot.hub !== offer.hub) blockers.push({ code: "hub", lotId: lot.id });
  if (!within(offer.pickupAt, lot.from, lot.until) || Date.parse(lot.until) < now) blockers.push({ code: "pickup", lotId: lot.id });
  if (lot.payment.trigger !== offer.payment.trigger || lot.payment.hours < offer.payment.hours) {
    blockers.push({ code: "payment", lotId: lot.id });
  }
  return blockers;
}

function quoteConditions(offer: Offer, quote: Quote, now: number): Blocker[] {
  const blockers: Blocker[] = [];
  if (quote.hub !== offer.hub) blockers.push({ code: "hub" });
  if (!within(offer.pickupAt, quote.from, quote.until) || Date.parse(quote.until) < now) blockers.push({ code: "pickup" });
  if (Math.min(Date.parse(offer.expiresAt), Date.parse(quote.expiresAt)) <= now) blockers.push({ code: "expired" });
  return blockers;
}

type CostedLot = { lot: Lot; grossPaise: number; floorPaise: number };

function priceLots(lots: Lot[], rate: Rate): CostedLot[] {
  return lots.map(lot => ({
    lot,
    grossPaise: amount(rate, lot.grams, "down"),
    floorPaise: amount(lot.minimum, lot.grams, "up"),
  }));
}

function cost(items: CostedLot[], offer: Offer, quote: Quote): Candidate {
  const lots = items.map(item => item.lot);
  const grams = lots.reduce((sum, lot) => sum + lot.grams, 0);
  const chargePaise = quote.fixedPaise + amount(quote.handling, grams, "up");
  const shares = allocate(chargePaise, lots);
  const blockers: Blocker[] = [];
  if (grams < offer.minGrams) blockers.push({ code: "minimum", difference: offer.minGrams - grams });
  if (grams > offer.maxGrams) blockers.push({ code: "maximum", difference: grams - offer.maxGrams });
  if (grams > quote.capacityGrams) blockers.push({ code: "capacity", difference: grams - quote.capacityGrams });
  const allocations = items.map(({ lot, grossPaise, floorPaise }, index) => {
    const netPaise = grossPaise - shares[index];
    if (netPaise < floorPaise) blockers.push({ code: "farmer-floor", lotId: lot.id, difference: floorPaise - netPaise });
    return { lotId: lot.id, farmerId: lot.farmerId, grams: lot.grams, grossPaise, floorPaise, chargePaise: shares[index], netPaise };
  });
  const invoicePaise = allocations.reduce((sum, item) => sum + item.grossPaise, 0);
  return { grams, invoicePaise, chargePaise, netPaise: invoicePaise - chargePaise, allocations, blockers };
}

export function evaluate(lots: Lot[], offer: Offer, quote: Quote, now: number): Candidate | undefined {
  if (!lots.length) return;
  const candidate = cost(priceLots(lots, offer.rate), offer, quote);
  candidate.blockers.push(...quoteConditions(offer, quote, now), ...lots.flatMap(lot => lotConditions(lot, offer, now)));
  return candidate;
}

function rank(a: Candidate, b: Candidate, preserve: Set<string>): number {
  const farmersA = new Set(a.allocations.map(allocation => allocation.farmerId));
  const farmersB = new Set(b.allocations.map(allocation => allocation.farmerId));
  const retained = (farmers: Set<string>) => [...farmers].filter(id => preserve.has(id)).length;
  return retained(farmersB) - retained(farmersA)
    || b.grams - a.grams || farmersB.size - farmersA.size || a.chargePaise - b.chargePaise
    || a.allocations.map(item => item.lotId).join(",").localeCompare(b.allocations.map(item => item.lotId).join(","));
}

function repairPrice(candidate: Candidate): Rate | undefined {
  if (!candidate.blockers.length || candidate.blockers.some(block => block.code !== "farmer-floor")) return;
  const tick = Math.max(...candidate.allocations.map(item => Math.ceil((item.floorPaise + item.chargePaise) * 1000 / item.grams)));
  if (tick >= 10_000_000) return;
  return quoteRate((tick / 100).toFixed(2));
}

export function search(lots: Lot[], offer: Offer | undefined, quote: Quote | undefined, now: number, options: {
  preserve?: string[];
  maxSubsets?: number;
} = {}): SearchResult {
  const reportedGrams = lots.reduce((sum, lot) => sum + lot.grams, 0);
  const base = { reportedGrams, compatibleGrams: 0, searched: 0, alternatives: [] };
  if (lots.length > MAX_LOTS) return { ...base, status: "needs-information", blockers: [{ code: "scope" }] };
  if (!offer || !quote || !lots.length) return { ...base, status: "needs-information", blockers: [{ code: "missing" }] };
  const terms = quoteConditions(offer, quote, now);
  if (terms.length) return { ...base, status: "infeasible", blockers: terms };
  const ordered = lots.slice().sort((a, b) => a.id.localeCompare(b.id));
  const eligible = ordered.filter(lot => lotConditions(lot, offer, now).length === 0);
  const priced = priceLots(eligible, offer.rate);
  const preserve = new Set(options.preserve);
  const top: Candidate[] = [];
  let compatible: Candidate | undefined;
  let diagnostic: Candidate | undefined;
  let searched = 0;
  const end = 1 << priced.length;
  for (let subset = 1; subset < end && searched < (options.maxSubsets ?? end); subset++) {
    searched++;
    const selected = priced.filter((_, index) => subset & (1 << index));
    const candidate = cost(selected, offer, quote);
    if (candidate.blockers.every(block => block.code === "minimum") && (!compatible || rank(candidate, compatible, preserve) < 0)) {
      compatible = candidate;
    }
    if (!candidate.blockers.length) {
      top.push(candidate);
      top.sort((a, b) => rank(a, b, preserve));
      if (top.length > 4) top.pop();
    } else if (!candidate.blockers.some(block => block.code === "maximum" || block.code === "capacity")
      && (!diagnostic || candidate.grams > diagnostic.grams
        || (candidate.grams === diagnostic.grams && candidate.blockers.length < diagnostic.blockers.length))) {
      diagnostic = candidate;
    }
  }
  const incomplete = searched < end - 1;
  const chosen = top[0];
  const candidate = chosen
    ? evaluate(eligible.filter(lot => chosen.allocations.some(item => item.lotId === lot.id)), offer, quote, now)
    : diagnostic;
  const valid = candidate?.blockers.length === 0;
  return {
    status: valid ? incomplete ? "feasible-ranking-incomplete" : "feasible" : incomplete ? "incomplete" : "infeasible",
    reportedGrams,
    compatibleGrams: (valid ? candidate : compatible)?.grams ?? 0,
    candidate,
    compatible: valid ? candidate : compatible,
    alternatives: top.slice(1),
    searched,
    blockers: candidate?.blockers ?? (eligible.length
      ? [{ code: quote.capacityGrams < offer.maxGrams ? "capacity" : "maximum" }]
      : ordered.flatMap(lot => lotConditions(lot, offer, now))),
    repairRate: !incomplete && candidate ? repairPrice(candidate) : undefined,
  };
}
