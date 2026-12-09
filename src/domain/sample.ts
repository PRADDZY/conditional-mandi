import { quoteRate } from "./terms";
import type { LotTerms, OfferTerms, QuoteTerms } from "./terms";

export const actors = [
  { key: "coordinator", name: "Meera Patil", role: "coordinator" },
  { key: "buyer", name: "Sahyadri Produce", role: "buyer" },
  { key: "reviewer", name: "FPO reviewer", role: "reviewer" },
  { key: "A", name: "Anita Jadhav", role: "farmer" },
  { key: "B", name: "Bhaskar More", role: "farmer" },
  { key: "C", name: "Chhaya Shinde", role: "farmer" },
  { key: "D", name: "Datta Pawar", role: "farmer" },
  { key: "E", name: "Esha Kale", role: "farmer" },
] as const;
export type SampleRole = typeof actors[number]["role"];

export function sample(now = new Date()) {
  const localDay = new Date(now.getTime() + 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
  const at = (time: string) => new Date(localDay + "T" + time + ":00+05:30").toISOString();
  const common = { variety: "Red onion", quality: "Sample grade A", hub: "Nashik collection hub" };
  const lots = [[160, "24"], [140, "26"], [120, "24"], [100, "24"], [100, "24"]]
    .map(([kg, minimum], index): LotTerms => ({
      ...common,
      grams: Number(kg) * 1000,
      minimum: quoteRate(String(minimum)),
      from: at("07:00"),
      until: at(index === 3 ? "09:00" : "11:00"),
      payment: { trigger: "delivery", hours: index === 2 ? 8 : 24 },
      statement: `I have ${kg} kg of red onion. I need at least ₹${minimum}/kg after freight and handling.`,
    }));
  const offers = ["28", "29", "29.08"].map((value): OfferTerms => ({
    ...common, name: `Sahyadri · ₹${value}/kg`, rate: quoteRate(value),
    minGrams: 500_000, maxGrams: 600_000, pickupAt: at("08:00"),
    payment: { trigger: "delivery", hours: 8 }, expiresAt: at("08:30"),
  }));
  const quote: QuoteTerms = {
    carrier: "Kisan Freight · sample", fixedPaise: 104_000, handling: quoteRate("1"),
    capacityGrams: 600_000, hub: common.hub, from: at("07:30"), until: at("08:30"),
    expiresAt: at("08:30"),
  };
  return { lots, offers, quote };
}
