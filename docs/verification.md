# Verification and requirements

| Requirement | Implementation | Evidence |
| --- | --- | --- |
| Dated, traceable market data | `src/domain/market.ts` and **Market and buyers** | The browser test checks the Solapur observation, date and typical rate. Records preserve the source classification, original unit and retrieval date. |
| Explain the group economics | `src/domain/engine.ts`, `src/domain/money.ts` | The exact scenario, one-paise floor, rounding, unit equivalence, incomplete search and compatibility checks run in Vitest. |
| Versioned acceptance, reservations and booking | `src/server/commands.ts`, `src/server/agreements.ts`, `db/001_initial.sql` | PostgreSQL tests cover same-stock contention, expiry, rollback, cross-workspace access, withdrawal, booking and buyer-safe projections. The browser loses an acceptance response, retries with the same command key, and sees exactly one recorded action. |
| Custody and settlement | `src/server/fulfilment.ts` and **Agreements** | A browser journey closes the repaired shipment after separate FPO and farmer receipts. A PostgreSQL test records rejected weight and an open issue. |
| Buyer evidence | `buyer_reviews` and **Market and buyers** | Review records identify the source, scope, reviewer, status and expiry. Dispatch checks the current review. |
| Gemini interpretation and contextual guidance | `app/api/gemini/route.ts`, `src/server/gemini.ts` | Controlled tests verify evidence, numeric preservation, incomplete statements and rejection of recommendations that contradict the engine. `npm run gemini:smoke` exercises a live configured provider independently. |
| English, Hindi and Marathi | `src/ui/language.tsx`, `src/ui/translations.ts` | A mobile browser test changes language during the same ₹13,520 calculation and publishes with the keyboard. Axe checks the published view for WCAG A and AA violations. |

## Sources and release gates

- The first release uses the dated MSAMB historical snapshot. The source changes daily and does not provide a tested refresh contract for this repository. [MSAMB wholesale observations](https://www.msamb.com/Sakal.aspx)
- The sample uses one onion variety, one scheduled pickup slot, a maximum of 15 whole lots, synthetic participants, and payment tracking for obligations, reports and receipts.
- Review module and whole-source coverage separately from browser runs. Treat the specification’s coverage targets as release gates and report any missed gate. CI artifacts retain the raw counts and a release manifest.
- Live Gemini verification requires a model and key. A hosted verification run requires a deployed build with PostgreSQL and the matching environment. Controlled tests and local production-mode browser tests record those limits separately.

## Local verification

The Windows production build passed 26 Vitest tests and four Chromium journeys. The latter cover the complete settlement, a lost acceptance response, mobile localization and keyboard interaction, and manual entry during a Gemini outage.

| Instrumented scope | Statements | Branches | Planned gate |
| --- | ---: | ---: | --- |
| Matching engine | 96.42% | 94.94% | Met |
| Server modules | 83.11% | 72.34% | Below target |
| Declared production source | 53.45% | 39.03% | Below target |

The production-source totals are 665 of 1,244 statements and 420 of 1,076 branches. Vitest includes the UI and records its uninstrumented files as uncovered. The browser results use the production build and PostgreSQL and are reported independently.
