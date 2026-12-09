import { z } from "zod";

export const quantity = z.number().int().min(1).max(100_000_000);
export const money = z.number().int().min(0).max(100_000_000_000);
export const instant = z.iso.datetime({ offset: true });
export const label = z.string().trim().min(1).max(120);
export const payment = z.object({
  trigger: z.enum(["delivery", "acceptance"]),
  hours: z.number().int().min(0).max(720),
});
export const rate = z.object({
  rupees: z.string().regex(/^\d{1,5}(\.\d{1,4})?$/),
  unit: z.enum(["kg", "quintal"]),
});

export const lotTerms = z.object({
  grams: quantity,
  variety: label,
  quality: label,
  hub: label,
  from: instant,
  until: instant,
  minimum: rate,
  payment,
  statement: z.string().trim().max(2000).optional(),
  negotiable: z.boolean().optional(),
}).refine(({ from, until }) => Date.parse(from) <= Date.parse(until),
  { path: ["until"], message: "Pickup window must end after it starts." });

export const offerTerms = z.object({
  name: label,
  rate,
  minGrams: quantity,
  maxGrams: quantity,
  variety: label,
  quality: label,
  hub: label,
  pickupAt: instant,
  payment,
  expiresAt: instant,
}).refine(({ minGrams, maxGrams }) => minGrams <= maxGrams,
  { path: ["maxGrams"], message: "Maximum quantity must cover the minimum." });

export const quoteTerms = z.object({
  carrier: label,
  fixedPaise: money,
  handling: rate,
  capacityGrams: quantity,
  hub: label,
  from: instant,
  until: instant,
  expiresAt: instant,
}).refine(({ from, until }) => Date.parse(from) <= Date.parse(until),
  { path: ["until"], message: "Carrier window must end after it starts." });

export type Rate = z.infer<typeof rate>;
export type LotTerms = z.infer<typeof lotTerms>;
export type OfferTerms = z.infer<typeof offerTerms>;
export type QuoteTerms = z.infer<typeof quoteTerms>;
export type Lot = LotTerms & { id: string; farmerId: string; version: number };
export type Offer = OfferTerms & { id: string; buyerId: string; version: number };
export type Quote = QuoteTerms & { id: string; version: number };

export function quoteRate(rupees: string, unit: Rate["unit"] = "kg"): Rate {
  return { rupees, unit };
}

export function within(time: string, from: string, until: string): boolean {
  const ms = Date.parse(time);
  return Date.parse(from) <= ms && ms <= Date.parse(until);
}
