import type { Extraction } from "./gemini";

type Field = keyof Extraction["fields"];
const unknown = { value: null, evidence: null };
const validation: Partial<Record<Field, RegExp>> = {
  quantityKg: /^\d{1,6}(\.\d{1,3})?$/,
  minimumRupees: /^\d{1,5}(\.\d{1,4})?$/,
  rateUnit: /^(kg|quintal)$/,
  priceBasis: /^(gross|net)$/,
  pickupFrom: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
  pickupUntil: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
  paymentTrigger: /^(delivery|acceptance)$/,
  paymentHours: /^\d{1,3}$/,
  negotiable: /^(yes|no)$/,
};
const kgUnit = "(?:kg\\b|kilograms?\\b|किलोग्राम|किग्रा|किलो)";
const quintalUnit = "(?:quintals?\\b|क्विंटल|क्विन्टल)";
const numeral = "(\\d+(?:\\.\\d+)?)";
const negation = /\b(?:not|never|no)\b|\bnon[- ]?negotiable\b|नहीं|नाही|नको/i;
const uncertainQuantity = /\b(?:about|roughly|estimate|maybe|around|up to|approximately)\b|लगभग|करीब|अंदाजे|सुमारे/i;
const delivery = /\b(?:delivery|delivered)\b|डिलीवरी|माल पहुँ|माल पोहो|सुपूर्दगी/i;
const acceptance = /\baccept(?:s|ed|ance)?\b|स्वीकृति|स्वीकृती|स्वीकार/i;
const produce = /\b(?:goods|delivery|delivered|produce|shipment|inspection)\b|माल|उपज|शेतमाल|तपासणी/i;
const pay = /\b(?:pay|paid|payment)\b|भुगतान|पेमेंट|रक्कम|पैसे/i;
const after = /\b(?:after|following|from)\b|के बाद|यानंतर|नंतर|पासून/i;
const before = /\bbefore\b|के पहले|से पहले|आधी|पूर्वी/i;
const proposal = /\b(?:proposal|agreement|offer|contract)\b|प्रस्ताव|करार/i;
const alternative = /\b(?:or|either)\b|या\s|किंवा/i;
const clauseBoundary = /(?<=[.!?।])\s+|[;\n]/;

function fold(text: string) {
  return text.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function digits(phrase: string) {
  return phrase.replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - "०".charCodeAt(0))).replace(/,(?=\d{3}\b)/g, "");
}

function measured(phrase: string, unit: string) {
  return Array.from(digits(phrase).matchAll(new RegExp(`${numeral}\\s*${unit}`, "gi")), match => Number(match[1]));
}

function pickupSupported(value: string, phrase: string, referenceDay: string) {
  const parsed = new Date(value + ":00+05:30");
  if (!Number.isFinite(+parsed) || new Date(+parsed + 330 * 60_000).toISOString().slice(0, 16) !== value) return false;
  const written = digits(phrase);
  const [day, time] = value.split("T");
  const tomorrow = new Date(Date.parse(referenceDay) + 86_400_000).toISOString().slice(0, 10);
  const dateSupported = written.includes(day)
    || (/\b(?:tomorrow)\b|उद्या|आने वाले कल/i.test(written) && day === tomorrow)
    || (/\btoday\b|आज/i.test(written) && day === referenceDay);
  return dateSupported && written.includes(time);
}

function validField(key: Field, value: string, phrase: string, context: string, referenceDay: string) {
  if (key === "negotiable") {
    const explicit = /negotiab|negotiat|open to discuss|बातचीत|मोलभाव|चर्चा|बदल.*(?:शक्य|संभव)/i.test(phrase);
    return explicit && (value === "yes") === !negation.test(context);
  }
  if (negation.test(phrase)) return false;
  switch (key) {
    case "quantityKg": return +value > 0 && +value <= 100_000 && !uncertainQuantity.test(context) && !negation.test(context)
      && (measured(phrase, kgUnit).includes(+value) || measured(phrase, quintalUnit).some(weight => weight * 100 === +value));
    case "minimumRupees": return measured(phrase, "(?:rupees?\\b|रुपये|रुपए|रुपय)").includes(+value)
      || Array.from(digits(phrase).matchAll(/(?:₹|Rs\.?\s*)\s*(\d+(?:\.\d+)?)/gi), match => Number(match[1])).includes(+value);
    case "rateUnit": return new RegExp(`(?:/\\s*|\\bper\\s+|प्रति\\s+|रुपये\\s+|रुपए\\s+)${value === "kg" ? kgUnit : quintalUnit}`, "i").test(phrase);
    case "priceBasis": return value === "net"
      ? /\bnet\b|after (?:freight|handling|deductions|costs)|निव्वळ|शुद्ध|कटौती के बाद|खर्च वजा/i.test(phrase)
      : /\bgross\b|before (?:freight|handling|deductions|costs)|सकल|कपातीपूर्वी|कटौती से पहले/i.test(phrase);
    case "pickupFrom":
    case "pickupUntil": return pickupSupported(value, phrase, referenceDay);
    case "paymentTrigger":
    case "paymentHours": return true; // Evaluated together against their payment clause below.
    default: return fold(phrase) === fold(value);
  }
}

function paymentSupported(result: Extraction, statement: string) {
  const trigger = result.fields.paymentTrigger;
  const hours = result.fields.paymentHours;
  if (!trigger.value || !trigger.evidence || hours.value === null || !hours.evidence || Number(hours.value) > 720) return false;
  const matching = statement.split(clauseBoundary).find(clause =>
    clause.includes(trigger.evidence!) && clause.includes(hours.evidence!));
  if (!matching || negation.test(matching) || !pay.test(matching) || !after.test(matching) || before.test(matching)
    || alternative.test(matching) || (acceptance.test(matching) && proposal.test(matching))) return false;
  const goodsAccepted = acceptance.test(matching) && produce.test(matching);
  if (trigger.value === "acceptance" ? !goodsAccepted : goodsAccepted || !delivery.test(matching)) return false;
  return measured(hours.evidence, "(?:hours?\\b|hrs?\\b|घंटे?|तास)").includes(+hours.value)
    || measured(hours.evidence, "(?:days?\\b|दिन|दिवस)").some(count => count * 24 === +hours.value!);
}

export function validateEvidence(result: Extraction, statement: string, referenceDay: string): Extraction {
  const fields = { ...result.fields };
  const clauses = statement.split(clauseBoundary);
  for (const key of Object.keys(fields) as Field[]) {
    const term = fields[key];
    const pattern = validation[key];
    const context = term.evidence && clauses.find(clause => clause.includes(term.evidence!));
    if (!term.value?.trim() || !term.evidence?.trim() || !context
      || (pattern && !pattern.test(term.value)) || !validField(key, term.value, term.evidence, context, referenceDay)) {
      fields[key] = unknown;
    } else if (key === "variety" || key === "quality" || key === "hub") {
      fields[key] = { value: term.evidence.trim(), evidence: term.evidence };
    }
  }
  if (!paymentSupported({ ...result, fields }, statement)) {
    fields.paymentTrigger = unknown;
    fields.paymentHours = unknown;
  }
  if (fields.pickupFrom.value && fields.pickupUntil.value && fields.pickupFrom.value > fields.pickupUntil.value) {
    fields.pickupFrom = unknown;
    fields.pickupUntil = unknown;
  }
  return { ...result, fields };
}
