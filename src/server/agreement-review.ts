import type { Snapshot } from "./agreements";
import type { Rate, OfferTerms } from "../domain/terms";
import type { Session } from "./session";

type CommercialValues = {
  text: string; time: string; money: number; mass: number; rate: Rate; payment: OfferTerms["payment"];
};
export type CommercialValue = { [K in keyof CommercialValues]: { kind: K; value: CommercialValues[K] } }[keyof CommercialValues];

type Fact = { label: string; value: CommercialValue };
export type Review = { grams: number; headline: { label: string; paise: number }; facts: Fact[] };
export type RevisionRow = { version: number; snapshot: Snapshot };
export type RevisionView = {
  version: number; grams: number; rate: Rate;
  changes: { label: string; before: CommercialValue; after: CommercialValue }[];
  compositionChanged: boolean;
};

const value = <K extends CommercialValue["kind"]>(kind: K, value: CommercialValues[K]) =>
  ({ kind, value }) as CommercialValue;
const fact = (label: string, term: CommercialValue): Fact => ({ label, value: term });

export function commercialReview(snapshot: Snapshot, viewer: Pick<Session, "id" | "role">): Review {
  const { candidate, offer, quote } = snapshot;
  const own = candidate.allocations.filter(row => row.farmerId === viewer.id);
  const sum = (field: "grams" | "grossPaise" | "chargePaise" | "netPaise" | "floorPaise") => own.reduce((total, row) => total + row[field], 0);
  const money = (label: string, amount: number) => fact(label, value("money", amount));
  const commercial = viewer.role === "farmer" ? [
    money("Your gross proceeds", sum("grossPaise")), money("Your allocated charges", sum("chargePaise")),
    money("Your net proceeds", sum("netPaise")), money("Your minimum net proceeds", sum("floorPaise")),
  ] : [
    fact("Buyer gross rate", value("rate", offer.rate)), money("Buyer invoice total", candidate.invoicePaise),
    ...(viewer.role === "buyer" ? [] :
      [money("Total charges", candidate.chargePaise), money("Estimated group net", candidate.netPaise)]),
  ];
  return {
    grams: viewer.role === "farmer" ? sum("grams") : candidate.grams,
    headline: viewer.role === "farmer" ? { label: "Your net proceeds", paise: sum("netPaise") }
      : viewer.role === "buyer" ? { label: "Buyer invoice total", paise: candidate.invoicePaise }
        : { label: "Estimated group net", paise: candidate.netPaise },
    facts: [
      ...commercial,
      fact("Payment", value("payment", offer.payment)),
      fact("Variety", value("text", offer.variety)),
      fact("Quality specification", value("text", offer.quality)),
      fact("Collection hub", value("text", offer.hub)),
      fact("Pickup (IST)", value("time", offer.pickupAt)),
      fact("Offer expiry (IST)", value("time", offer.expiresAt)),
      fact("Carrier", value("text", quote.carrier)),
    ],
  };
}

export function revisionHistory(rows: RevisionRow[], viewer: Pick<Session, "id" | "role">): RevisionView[] {
  return rows.map((row, index) => {
    const earlier = rows[index + 1];
    const previous = earlier?.version === row.version - 1 ? earlier.snapshot : undefined;
    const review = commercialReview(row.snapshot, viewer);
    const before = previous ? commercialReview(previous, viewer) : undefined;
    const changes: RevisionView["changes"] = [];
    if (before) {
      if (review.grams !== before.grams) changes.push({
        label: "Proposal quantity", before: value("mass", before.grams), after: value("mass", review.grams),
      });
      for (const [factIndex, item] of review.facts.entries()) {
        const previousValue = before.facts[factIndex].value;
        if (JSON.stringify(item.value) !== JSON.stringify(previousValue)) {
          changes.push({ label: item.label, before: previousValue, after: item.value });
        }
      }
    }
    const lotIds = (snapshot: Snapshot) => snapshot.lots.map(lot => lot.id).sort().join(",");
    return {
      version: row.version, grams: review.grams, rate: row.snapshot.offer.rate, changes,
      compositionChanged: Boolean(previous && lotIds(previous) !== lotIds(row.snapshot)),
    };
  });
}
