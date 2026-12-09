export const marketSource = "https://www.msamb.com/Sakal.aspx";

const snapshot = {
  commodity: "Onion",
  variety: "Red onion",
  sourceClassification: "लाल",
  grade: null,
  unit: "quintal",
  priceBasis: "Typical rate (सर्वसाधारण दर)",
  observed: "2026-12-08",
  retrieved: "2026-12-09",
  source: marketSource,
} as const;

export const observations = [
  { id: "msamb-solapur-red-2026-12-08", market: "Solapur", minimum: 200, maximum: 5250, typical: 2600, ...snapshot },
  { id: "msamb-dhule-red-2026-12-08", market: "Dhule", minimum: 910, maximum: 3670, typical: 2600, ...snapshot },
  { id: "msamb-jalgaon-red-2026-12-08", market: "Jalgaon", minimum: 1000, maximum: 2700, typical: 1875, ...snapshot },
  { id: "msamb-nagpur-red-2026-12-08", market: "Nagpur", minimum: 3000, maximum: 4000, typical: 3750, ...snapshot },
];

export function comparableMarkets(variety: string) {
  return observations.filter(row => row.variety.toLowerCase() === variety.trim().toLowerCase());
}
