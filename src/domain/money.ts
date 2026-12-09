import type { Rate } from "./terms";

function fraction(rate: Rate, grams: number): [bigint, bigint] {
  const [whole, decimal = ""] = rate.rupees.split(".");
  const rupees = BigInt(whole + decimal);
  const gramsPerUnit = rate.unit === "kg" ? 1_000n : 100_000n;
  return [rupees * 100n * BigInt(grams), gramsPerUnit * 10n ** BigInt(decimal.length)];
}

export function amount(rate: Rate, grams: number, round: "up" | "down"): number {
  const [numerator, denominator] = fraction(rate, grams);
  return Number((numerator + (round === "up" ? denominator - 1n : 0n)) / denominator);
}

export function allocate(costPaise: number, lots: { id: string; grams: number }[]): number[] {
  const total = BigInt(lots.reduce((sum, lot) => sum + lot.grams, 0));
  const shares = lots.map(({ grams, id }, index) => {
    const scaled = BigInt(costPaise) * BigInt(grams);
    return { index, id, paise: Number(scaled / total), remainder: scaled % total };
  });
  const residual = costPaise - shares.reduce((sum, share) => sum + share.paise, 0);
  const ranked = shares.slice().sort((a, b) => a.remainder === b.remainder
    ? a.id < b.id ? -1 : a.id === b.id ? 0 : 1
    : a.remainder > b.remainder ? -1 : 1);
  for (const share of ranked.slice(0, residual)) share.paise++;
  return shares.map(share => share.paise);
}

export function netRatePaise(netPaise: number, grams: number): number {
  return Math.floor(netPaise * 1_000 / grams);
}
