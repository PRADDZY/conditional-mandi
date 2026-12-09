import type { Rate } from "../domain/terms";

export function rupees(paise: number, language = "en-IN") {
  return new Intl.NumberFormat(language, {
    style: "currency", currency: "INR", minimumFractionDigits: paise % 100 === 0 ? 0 : 2, maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function kg(grams: number, language = "en-IN") {
  return new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(grams / 1000);
}

export function rateLabel(rate: Rate) {
  return `₹${rate.rupees}/${rate.unit}`;
}

export function dateTime(date: string | Date, language = "en-IN") {
  return new Intl.DateTimeFormat(language, {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  }).format(new Date(date));
}

export function istInput(date: string | Date) {
  return new Date(+new Date(date) + 330 * 60_000).toISOString().slice(0, 16);
}

export function fromIst(value: string) {
  return new Date(value + "+05:30").toISOString();
}
