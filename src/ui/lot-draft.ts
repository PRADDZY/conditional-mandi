import { lotTerms } from "../domain/terms";
import type { LotTerms } from "../domain/terms";
import type { Extraction } from "../server/gemini";
import { fromIst, istInput } from "./format";

const fieldLabels = {
  kg: "Firm quantity (kg)",
  variety: "Variety",
  quality: "Quality specification",
  hub: "Collection hub",
  minimum: "Minimum rate (₹)",
  basis: "Rate basis",
  minimumUnit: "Minimum rate unit",
  from: "Pickup from (IST)",
  until: "Pickup until (IST)",
  trigger: "Payment trigger",
  hours: "Payment within (hours)",
} as const;
export type RequiredLotField = keyof typeof fieldLabels;
export type LotField = RequiredLotField | "negotiable";
type Provenance = { kind: "entered" | "existing" | "statement" | "copied"; source?: string };
type DraftTerm = { value: string; provenance?: Provenance };
export type LotDraft = Record<LotField, DraftTerm>;
type DraftUpdates = Partial<Record<LotField, { value: string; provenance: Provenance }>>;
const required = Object.keys(fieldLabels) as RequiredLotField[];

export function updateLotDraft(draft: LotDraft, updates: DraftUpdates): LotDraft {
  return { ...draft, ...updates };
}

function sharedValues(terms: LotTerms) {
  return {
    variety: terms.variety, quality: terms.quality, hub: terms.hub,
    from: istInput(terms.from), until: istInput(terms.until),
    trigger: terms.payment.trigger, hours: String(terms.payment.hours),
  };
}

function provenanceFor(values: Partial<Record<LotField, string>>, provenance: Provenance): DraftUpdates {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value, provenance }]));
}

export function lotDraft(terms?: LotTerms): LotDraft {
  const empty = Object.fromEntries([...required, "negotiable"].map(field => [field, { value: "" }])) as LotDraft;
  if (!terms) return empty;
  return updateLotDraft(empty, provenanceFor({
    ...sharedValues(terms), kg: String(terms.grams / 1000),
    minimum: terms.minimum.rupees, basis: "net", minimumUnit: terms.minimum.unit,
    negotiable: terms.negotiable ? "yes" : "no",
  }, { kind: "existing" }));
}

export function copySharedTerms(draft: LotDraft, terms: LotTerms, source: string) {
  return updateLotDraft(draft, provenanceFor(sharedValues(terms), { kind: "copied", source }));
}

export function applySuggestions(draft: LotDraft, { fields }: Extraction) {
  const priceComplete = fields.priceBasis.value && fields.rateUnit.value && fields.minimumRupees.value;
  const paymentComplete = fields.paymentTrigger.value && fields.paymentHours.value !== null;
  const pairs: [LotField, { value: string | null; evidence: string | null }][] = [
    ["kg", fields.quantityKg], ["variety", fields.variety], ["quality", fields.quality], ["hub", fields.hub],
    ["from", fields.pickupFrom], ["until", fields.pickupUntil], ["negotiable", fields.negotiable],
  ];
  if (priceComplete) pairs.push(["basis", fields.priceBasis], ["minimum", fields.minimumRupees], ["minimumUnit", fields.rateUnit]);
  if (paymentComplete) pairs.push(["trigger", fields.paymentTrigger], ["hours", fields.paymentHours]);
  return updateLotDraft(draft, Object.fromEntries(pairs.flatMap(([field, suggestion]) =>
    suggestion.value && suggestion.evidence
      ? [[field, { value: suggestion.value, provenance: { kind: "statement", source: suggestion.evidence } }]]
      : [])));
}

function pickupInstant(value: string) {
  try {
    const instant = fromIst(value);
    return istInput(instant) === value ? instant : undefined;
  } catch {
    return undefined;
  }
}

export function completeLotDraft(draft: LotDraft, statement: string) {
  const missing = required.filter(field => !draft[field].value.trim());
  if (missing.length) return { missing: missing.map(field => fieldLabels[field]), field: missing[0] };
  if (draft.basis.value !== "net") return { field: "basis" as const, error: "Confirm a minimum net rate after costs." };
  const terms = lotTerms.safeParse({
    grams: Math.round(Number(draft.kg.value) * 1000),
    variety: draft.variety.value, quality: draft.quality.value, hub: draft.hub.value,
    minimum: { rupees: draft.minimum.value, unit: draft.minimumUnit.value },
    from: pickupInstant(draft.from.value), until: pickupInstant(draft.until.value),
    payment: { trigger: draft.trigger.value, hours: Number(draft.hours.value) },
    statement: statement.trim() || undefined, negotiable: draft.negotiable.value === "yes",
  });
  if (terms.success) return { terms: terms.data };
  const [first, second] = terms.error.issues[0].path;
  if (first === "statement") return { error: "Keep the original statement under 2,000 characters." };
  const field = first === "grams" ? "kg" : first === "minimum" ? second === "unit" ? "minimumUnit" : "minimum"
    : first === "payment" ? second === "trigger" ? "trigger" : "hours" : first as RequiredLotField;
  return { field, error: "Check the value for {field}.", label: fieldLabels[field] };
}
