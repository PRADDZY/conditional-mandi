# Verification and requirements

| Requirement | Implementation | Evidence |
| --- | --- | --- |
| Dated, traceable market data | `src/domain/market.ts` and **Market and buyers** | The browser test checks the Solapur observation, date and typical rate. Records preserve the source classification, original unit and retrieval date. |
| Explain the group economics | `src/domain/engine.ts`, `src/domain/money.ts` | The exact scenario, one-paise floor, rounding, unit equivalence, incomplete search and compatibility checks run in Vitest. |
| Versioned acceptance, reservations and booking | `src/server/commands.ts`, `src/server/agreement-review.ts`, `src/ui/command-controller.ts` | PostgreSQL tests cover competing approvals, expiry, withdrawal, booking and role-filtered commercial history. Component tests cover recovery after a saved command and failed refresh. The browser retries a lost acknowledgement with the same key. |
| Explicit farmer terms | `src/ui/lot-draft.ts`, `src/ui/forms.tsx` | Component tests check blank fields, provenance, exact corrections and stale suggestions. The browser records and confirms a lot after a simulated Gemini outage. |
| Custody and settlement | `src/server/fulfilment.ts`, `src/server/settlement-ledger.ts` and **Agreements** | Projection and PostgreSQL tests check upcoming and overdue receipts, partial reports, receipt confirmation, rejected stock and open issues. The browser confirms both payment legs and closes the shipment. |
| Buyer evidence | `buyer_reviews` and **Market and buyers** | Review records identify the source, scope, reviewer, status and expiry. Dispatch checks the current review. |
| Gemini interpretation and contextual guidance | `app/api/gemini/route.ts`, `src/server/gemini.ts`, `src/server/gemini-evidence.ts` | Tests exercise the SDK adapter with controlled replies and the route with PostgreSQL. They check timing, evidence, roles, rate limits and stale recommendations. `npm run gemini:smoke` records a separate live-provider result when configured. |
| English, Hindi and Marathi | `src/ui/language.tsx`, `src/ui/translations.ts` | A mobile browser test changes language during the same ₹13,520 calculation, tabs to publish and accepts the Hindi terms as a farmer. Axe checks that view for WCAG A and AA violations. |

## Sources and release gates

- The first release uses the dated MSAMB historical snapshot. The source changes daily and does not provide a tested refresh contract for this repository. [MSAMB wholesale observations](https://www.msamb.com/Sakal.aspx)
- The sample uses one onion variety, one scheduled pickup slot, a maximum of 15 whole lots, synthetic participants, and payment tracking for obligations, reports and receipts.
- The buyer’s delivery inspection records delivery and any accepted quantity. The delivery clock starts at that record. The goods-acceptance clock also requires positive accepted weight. Both payment legs use the deadline displayed on the agreement version, since that version contains one agreed payment clause. Proposal consent and handover do not start the clock.
- The production-source gate is 90% statements and lines and 85% branches. The engine, money and conditions gate is 95% statements and lines and 90% branches. Server and UI scopes each require 90% statements and lines and 85% branches. Vitest includes unexecuted files under `app/` and `src/`.
- Live Gemini verification requires `GEMINI_API_KEY` and `GEMINI_MODEL`. A hosted verification run requires a deployed build with PostgreSQL and the matching environment. Use `MANDI_TEST_URL` to run the browser suite against that URL. Verify the Cloudflare source and version alongside the hosted report.

## Local verification

Generate `verification/summary.md` and `verification/release-evidence.json` with `npm run --silent evidence` after the tests. The summary shows the measured coverage and gate outcomes for the checked-out revision. Use `npm run --silent evidence -- --enforce` to enforce the gates.

The `verification-<SHA>` GitHub Actions artifact retains `coverage/coverage-summary.json`, `coverage/coverage-final.json`, the Vitest and Playwright JSON reports, the Playwright HTML report, the browser accessibility attachment and the Gemini smoke result. CI uploads the available reports even when a gate fails. Browser passes and Vitest coverage are separate measurements.
