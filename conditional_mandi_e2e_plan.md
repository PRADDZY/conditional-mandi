# Conditional Mandi — end-to-end product and evaluation plan

**Prepared:** 9 December 2026, India time  
**Track:** MANDISETU, PromptWars × HackAegis  
**Status:** Planning specification. No application implementation, deployment, registration, submission, or user outreach is included in this work.

## 1. The decision

Build a web application for the **FPO field coordinator who must turn several conditional promises of produce into one shipment that everyone can accept**.

The central question is:

> Can this particular group sell to this buyer, with this transport arrangement, while satisfying every participating farmer’s minimum net proceeds, pickup requirements, and payment terms?

The useful discovery is that **reported stock, stock compatible with a particular proposal, and stock accepted for those exact terms are different quantities**. Losing a participant can reduce both shipment quantity and the remaining farmers’ net proceeds because fewer kilograms share the fixed freight charge.

The product’s defining behavior is a versioned agreement that explains why it works, identifies what prevents it from working, and loses readiness when a material condition changes. Gemini translates informal statements into reviewable conditions and explains calculated results. A deterministic engine owns the arithmetic and feasibility decision.

### Initial operating scope

| Choice | Planned boundary | Why |
| --- | --- | --- |
| Primary operator | One FPO field coordinator | A concrete person responsible for assembling commitments |
| Farmer interface | Small mobile web views for produce, decisions, and payments | Avoid requiring each farmer to operate an administrative dashboard |
| Commodity | One onion variety and an explicitly defined buyer quality specification in the sample | Keep quality and unit comparisons meaningful; these are sample assumptions |
| Logistics | One collection hub and one chosen pickup slot per proposal | A defensible shared-cost allocation without pretending to solve routing |
| Quantity | Whole, firm, explicitly confirmed lots | Separate firm availability from harvest estimates and unapproved partial sales |
| Search size | Up to 15 eligible lots in an explicitly selected scope | Enables exact enumeration and a clear infeasibility claim within that scope |
| Languages | English, Hindi, and Marathi across the actual critical journey | Include comprehension and corrections, not only translated navigation |
| Financial operation | Calculate and track quoted/actual amounts and evidence | The prototype does not move money or provide escrow |
| Data | Sourced, dated market references; explicit buyer and transport quotes | A market observation is different from an executable offer |

More commodities, flexible partial allocations, multiple collection points, route optimization, credit, escrow, and price forecasting are later extensions. The first release must complete the selected agreement lifecycle before adding these.

## 2. Evidence and what remains a hypothesis

### User-need evidence

An agriculture forum discussion describes urgent cash needs, unreliable purchasing, delayed payment after initially prompt transactions, distribution constraints, and minimum volumes. These are anecdotes that help identify questions; they do not establish prevalence or validate this product. A NABARD-supported study also discusses marketing constraints involving cash needs, transport, small quantities, and payment timing. [S3, S4]

Existing FPO software already advertises member management, pooled lots, buyer offers, settlements, and accounts. Those features alone would not distinguish this proposal. The chosen focus is the **formation and revision of a conditionally acceptable shipment**, including the interaction between membership, cost sharing, individual terms, and approvals. This research does not establish a worldwide novelty claim. [S5]

### Hypotheses to validate later

- Coordinators repeatedly negotiate conditions that are currently held in calls, messages, and memory.
- Knowing the exact blocker is more useful than merely seeing total available quantity.
- Farmers understand and will use a minimum net-proceeds condition when deductions are explained.
- A practical acknowledgement mechanism can be established for farmers without independent smartphone access.
- The coordinator is willing to maintain sufficiently accurate stock, quote, and payment information.

Forum research supports investigating this workflow. It does not substitute for observing one real FPO sale. No field validation or user interviews have been conducted for this plan.

### HackAegis facts and unknowns

The supplied brief identifies the 9 December 2026 online, solo event and its MANDISETU expectations. The exact linked event page could not be retrieved. Its cutoff, build-window restrictions, submission format, current scoring weights, and mandatory tooling remain unverified. Do not import requirements from another PromptWars chapter. The brief’s Gemini expectation is the basis for the planned AI integration. [S1]

The user says this event reuses the previous Hack2skill AI evaluator. Use that as a planning premise, while retaining the distinction between the previous export and the current event’s undisclosed configuration.

## 3. What the previous evaluation changes

### Recovered evidence

The Kaam Kundali export explicitly identifies `engine: gemini` and `codeType: CODE_EVALUATION`. Its explanation recognized the Google SDK, model, implementation files, and their relationship to the problem statement. The exported category weights were: [S2]

| Category | Previous exported weight | Consequence for this plan |
| --- | ---: | --- |
| Problem statement alignment | 33.3333% | Every MANDISETU requirement needs implemented behavior and an inspectable path |
| Code quality | 22.2222% | One authoritative domain model; explicit invariants and boundaries |
| Security | 16.6667% | Protect private floors, role authority, revisions, and reservations |
| Efficiency | 11.1111% | Bounded search, measured behavior, and no repeated LLM calls for arithmetic |
| Testing | 8.3333% | Demonstrate domain correctness and the real persistence/authorization boundary |
| Accessibility | 8.3333% | Make entering, correcting, reviewing, and accepting terms accessible |

These are **historical weights, not confirmed HackAegis weights**.

The subsequent postmortem recorded overall score 95.40 → 93.24 and Testing 93.75 → 71. At the prior weight, Testing accounts for approximately 1.90 of the 2.16 lost points. The inspected later source had 103 Vitest tests, 21 browser tests, and passing CI, but only 34.57% statement coverage in the Vitest report; the production Supabase adapter had 5.88%. Browser execution was not included in that Vitest measurement. The exact evaluated commit was unknown. [S2a]

The postmortem did **not** prove why the evaluator assigned 71. Under the apparent earlier Testing blend, coverage alone cannot produce a score below 75 while the other subscore remains 100. File length, JSDoc density, evaluator randomness, and competitor changes were not established causes. [S2a]

### Required changes in decision process

1. Plan measurable coverage of production modules from the start.
2. Exercise the actual database adapter, transactions, and authorization policies.
3. Treat passing test counts, release reproducibility, and evaluator outcomes as separate evidence.
4. Keep the submitted source, deployed demo, documentation, fixtures, and reports tied to the same release.
5. Make the real Gemini contribution discoverable in source and through the product.
6. Use the rubric to organize evidence; do not predict points for a refactor or promise a rank.
7. After an evaluation, retain the raw export and source snapshot before selecting the next change.

Do not reproduce the prior mistake by adding many shallow tests, hiding hard-to-cover modules, or presenting a favorable coverage slice as whole-application coverage.

## 4. Traceability to MANDISETU

| Brief requirement | Planned behavior | Observable acceptance evidence |
| --- | --- | --- |
| Reliable market intelligence | Dated market observations with source and unit | A record exposes market, commodity, variety/grade availability, price basis, observation date, and retrieval date |
| Compare location, commodity, grade, quantity | Relevant references and buyer offers filtered by these fields | Unknown grade and incompatible units cannot silently become equivalent |
| Selling recommendations | Feasible proposals and explained alternatives | Recommendation identifies the selected terms, assumptions, and reasons |
| Net realization including costs | Per-member gross, freight, handling, other deductions, and net | Every paisa reconciles; a lower headline offer can be compared on net proceeds |
| Collective selling/FPOs | Assemble compatible member lots into one proposal | Shared-cost changes are recalculated when membership changes |
| Verified buyers | Discovery plus evidence-based buyer review workflow | Reviewer, checked scope, evidence source, date, expiry, and status are visible; simulation is labelled |
| Requests/orders/transactions | Versioned proposal through delivery and settlement | History distinguishes agreement, handover, acceptance, payment report, and receipt |
| Multilingual, simple experience | English/Hindi/Marathi critical flow and read-back | A farmer can correct a misunderstood quantity and understand changed terms |
| Effective Gemini and prompts | Extraction, clarification, and grounded explanation | Actual SDK call, validated output, human confirmation, and prompt evaluation cases |
| Honest estimates and outcomes | Quoted, estimated, recorded, and confirmed states | No market observation or calculation appears as guaranteed sale/payment |

This mapping should become a short repository document during implementation, with links to the actual modules and tests after they exist. The mapping itself is not proof that the requirements have been implemented.

## 5. Roles, authority, and consent

| Role | Authorized actions | Boundary |
| --- | --- | --- |
| Farmer | Declare/correct stock and conditions; accept/decline their allocation; confirm receipt; raise an issue | Cannot accept another farmer’s terms or see their private minimum |
| Coordinator | Record conversations, prepare proposals, request missing information, compare alternatives, record operations | Recording a statement does not create independent farmer acceptance |
| Buyer | Publish an offer, submit evidence, accept aggregate terms, record delivery findings and payment reports | Cannot inspect individual floors by default or silently alter accepted terms |
| FPO reviewer | Review buyer evidence and authorized representation, handle exceptions, audit history | Cannot rewrite an approval or convert an unconfirmed payment into confirmed receipt |
| Transport actor/coordinator | Record the quote, capacity, booking, collection and delivery evidence | A quote or booking alone does not prove physical collection |

Keep four acknowledgements separate:

1. **Understanding confirmed:** the extracted statement is correct.
2. **Availability confirmed:** the produce and conditions are current.
3. **Proposal accepted:** this quantity and this exact version of terms are accepted.
4. **Receipt confirmed:** this settlement amount was received.

Assisted entry starts as “Recorded by coordinator; farmer confirmation pending.” If a later pilot accepts staff-recorded oral acknowledgement, preserve that provenance and the authority supporting it. Do not display it as an independently authenticated farmer action.

An explicitly labelled simulation may switch among sample roles. Real accounts must remain separate; role switching is not an authorization shortcut.

## 6. Screens and the complete journey

### Screen 1 — Entry and context

The real workspace establishes organization, role, and language. The demonstration provides an isolated synthetic workspace with a clear sample label and reset control. It should not require judges to supply a phone number or create an account to inspect the sample workflow.

### Screen 2 — Describe produce

A farmer or coordinator enters a short message. Voice input can be a later enhancement if it works reliably; typed and pasted text must already complete the journey.

Capture owner, commodity, variety, quality declaration, quantity and unit, whole-lot rule, collection hub, availability window, minimum net proceeds, and payment requirement. A farmer may also explicitly mark a condition as negotiable. That allows a request for a change; it never authorizes the app to change the condition itself.

Examples that must remain unresolved until clarified:

- “Six crates” without crate weight.
- “₹26” without whether it is gross or net and per which unit.
- “Payment quickly” without a defined trigger/deadline.
- “Tomorrow morning” without a resolved local date/window.
- “Good quality” without a compatible specification.
- “Between 80 and 160 kg expected” without firm available quantity.

### Screen 3 — Confirm understanding

Show the original words beside extracted fields. Each field can expose its supporting phrase. Unknown fields are explicit. Let the user edit numbers, dates, units, and price basis before confirming.

Read back the result in plain language: quantity, minimum proceeds after stated costs, pickup window, and payment timing. A change to display language does not change the commercial terms; a correction to the underlying term does.

### Screen 4 — Market context and offer comparison

Show dated references for comparable markets and actual buyer offers separately. Columns include location, commodity/specification, unit, source date, quantity range, gross price, itemized charges, estimated net, payment terms, and buyer evidence status.

An AGMARKNET-derived modal price is context, not a promise that this farmer can sell that quantity at that price. The OGD catalog describes daily wholesale minimum, maximum, and modal observations. During this research its retrieved page did not establish a working row-level feed, so live integration remains an implementation gate. [S6]

If the live adapter is unavailable, use a traceable imported historical snapshot with the original observation dates and source. A fetch today must not relabel an old price as today’s price. Fabricated values belong only in an explicitly synthetic scenario.

### Screen 5 — Buyer and logistics terms

Buyer terms must include price basis, min/max quantity, specification/acceptance basis, location, pickup/delivery window, payment trigger/deadline, permitted deductions, and expiry.

Transport terms must identify fixed and variable charges, capacity, quote validity, route/hub, who pays, and what is included. Missing charges remain unknown. Zero charges must be explicitly recorded as zero with their source.

### Screen 6 — Assemble the proposal

The coordinator chooses a buyer offer, transport quote, and eligible scope. The engine produces a particular candidate and a per-farmer payout.

Show three separate quantities:

- **Reported:** confirmed active stock in the selected scope, excluding stock already reserved elsewhere.
- **Candidate-compatible:** quantity in a specific composition satisfying its members’ modeled terms under the calculated group costs. It may still fall below the buyer minimum; state that prominently.
- **Accepted:** quantity reserved by farmers who accepted the exact current proposal revision.

Do not sum independently calculated matches: shared freight makes compatibility depend on composition. If there are several candidates, show one selected candidate and its alternatives rather than a misleading universal compatible total.

### Screen 7 — Review and accept

Each farmer sees their own quantity, gross value, allocated charges, net estimate/amount, quality conditions, pickup, payment, expiry, and change summary. Buyer sees aggregate terms and the agreed acceptance basis. Private farmer floors and exact farmer-level blocker traces are restricted.

Submitting acceptance must receive a server acknowledgement. While offline or pending, show “Not submitted” or “Submitting,” not “Accepted.”

### Screen 8 — Dispatch readiness

Ready for pickup requires current acceptances from all required parties, valid reservations, valid buyer/transport quotes, sufficient quantity/capacity, compatible terms, required review/evidence status, and no unresolved blocker. Expiry and revision checks run when reading/transitioning critical state, not only in a scheduled cleanup job.

Readiness describes recorded conditions. It does not guarantee arrival, quality, or payment.

### Screen 9 — Pickup and delivery

Record planned, weighed, handed-over, delivered, accepted, and rejected quantities separately, with actor, time, and evidence. If weight changes at collection before handover, recompute and obtain the necessary agreement before dispatch. Do not silently preserve a now-invalid payout estimate.

After physical handover, the produce cannot simply become available inventory again. Rejection, loss, return, or a dispute becomes a fulfilment exception with explicit custody and next actions.

### Screen 10 — Settlement and issues

Show buyer → FPO and FPO → farmer payment legs separately. “Payment reported” and “Receipt confirmed” are distinct.

A final statement reconciles planned/actual accepted weight, gross value, each accepted deduction, shared charges, net due, payment reports, confirmed receipts, and disputed amounts. Record actual outcomes without overwriting the accepted proposal. Unexpected deductions require review; do not quietly spread a shortfall over other farmers.

## 7. Worked scenario: the centerpiece of the demo

**All farmers, prices, buyer offers, freight, and verification evidence in this scenario are synthetic. No value is a current market quotation.**

The sample clock resolves a shared pickup date, pickup at 8 a.m., and same-day payment on a defined trigger. All four lots share the same declared quality specification and collection point.

| Farmer | Whole lot | Minimum net rate | Additional condition |
| --- | ---: | ---: | --- |
| A | 160 kg | ₹24/kg | Common agreed pickup/payment terms |
| B | 140 kg | ₹26/kg | Common agreed pickup/payment terms |
| C | 120 kg | ₹24/kg | Same-day scheduled payment |
| D | 100 kg | ₹24/kg | Pickup before 9 a.m. |
| Total | 520 kg | | |

Buyer accepts 500–600 kg. Freight is ₹1,040 fixed plus ₹1/kg handling, with no other deductions in this sample.

### A. Initial gross offer ₹28/kg

At 520 kg, charges are ₹1,560, or ₹3/kg. Net is ₹25/kg.

| Farmer | Gross | Charges | Net | Required minimum | Outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| A | ₹4,480 | ₹480 | ₹4,000 | ₹3,840 | Pass |
| B | ₹3,920 | ₹420 | ₹3,500 | ₹3,640 | Fail by ₹140 |
| C | ₹3,360 | ₹360 | ₹3,000 | ₹2,880 | Pass |
| D | ₹2,800 | ₹300 | ₹2,500 | ₹2,400 | Pass |
| Total | ₹14,560 | ₹1,560 | ₹13,000 | | No feasible deal |

All four lots are needed to reach 500 kg: removing even the smallest leaves 420 kg. The only quantity-eligible subset violates B’s floor. This provides a complete explanation for infeasibility within these four whole lots.

The A+C+D composition contains 380 kg. Its costs must be recomputed at 380 kg: ₹1,420 total and approximately ₹24.2631/kg net. Those participants’ floors pass, but the buyer’s minimum fails. The UI may show this as a participant-compatible diagnostic candidate, never as a feasible sale or as 380 kg earning the original ₹25/kg.

### B. Revised gross offer ₹29/kg

Charges remain ₹1,560. All farmers receive ₹26/kg net.

| Farmer | Gross | Charges | Net |
| --- | ---: | ---: | ---: |
| A | ₹4,640 | ₹480 | ₹4,160 |
| B | ₹4,060 | ₹420 | ₹3,640 |
| C | ₹3,480 | ₹360 | ₹3,120 |
| D | ₹2,900 | ₹300 | ₹2,600 |
| Total | ₹15,080 | ₹1,560 | ₹13,520 |

State: **Feasible proposal; awaiting required acceptances.** Accepted quantity is still zero until the sample actors accept. Only after all readiness gates pass may the shipment become ready.

### C. C withdraws 120 kg before handover

Remaining quantity is 400 kg. Charges become ₹1,440, or ₹3.60/kg. Net falls to ₹25.40/kg.

| Farmer | Gross | New charges | New net |
| --- | ---: | ---: | ---: |
| A | ₹4,640 | ₹576 | ₹4,064 |
| B | ₹4,060 | ₹504 | ₹3,556 |
| D | ₹2,900 | ₹360 | ₹2,540 |
| Total | ₹11,600 | ₹1,440 | ₹10,160 |

There are two blockers: 100 kg short of the buyer minimum, and B is ₹84 below their ₹3,640 floor. Lowering the buyer minimum alone cannot repair the proposal. Readiness must disappear, and old acceptances must not authorize the new cost shares.

### D. Precise proposed repairs

| Change | Calculated result | Status |
| --- | --- | --- |
| Add a compatible 120 kg lot at ₹29 gross | 520 kg, ₹26/kg net | Feasible proposal once the lot's availability and compatible terms are confirmed; readiness still requires acceptance |
| Add only 100 kg at ₹29 gross | 500 kg, ₹25.92/kg net | Still fails B’s floor |
| Add 100 kg and buyer raises gross to ₹29.08 | Invoice ₹14,540; charges ₹1,540; net ₹13,000 | ₹26/kg net for all selected kilograms |
| Buyer accepts 400 kg and raises gross to ₹29.60 | Invoice ₹11,840; charges ₹1,440; net ₹10,400 | ₹26/kg net for the remaining group |

A replacement is a proposed condition for repair, not an invented real supplier. In the sample, the additional farmer must be explicitly introduced, their terms confirmed, and the new proposal accepted.

### E. Close the journey

Use the 100 kg replacement plus ₹29.08 proposal for a complete successful sample settlement. At full accepted weight and unchanged agreed charges, the planned net amounts are A ₹4,160, B ₹3,640, D ₹2,600, and replacement E ₹2,600. Total is ₹13,000.

Then show a separate exception case: part of a lot is rejected or an extra deduction is reported. The app records the claim, evidence, revised preview, and unresolved amount. It does not automatically declare the original minimum fulfilled or the deduction accepted.

## 8. Domain engine specification

### Feasibility model

For a selected group S, let Q be its total quantity, p the buyer’s uniform gross rate, F fixed freight, and v variable charges per kg.

\[
Q = \sum_{i\in S} q_i, \quad C(Q)=F+vQ
\]

For the initial quantity-proportional cost allocation:

\[
C_i=q_i\left(v+\frac{F}{Q}\right), \quad N_i=pq_i-C_i
\]

Before rounding, the common net rate is:

\[
p-v-\frac{F}{Q}
\]

Every selected farmer must satisfy their own floor and other hard conditions. The group must satisfy buyer min/max, capacity, location, quality, time, and payment terms. Hard conditions cannot become penalties that the engine trades away.

This allocation is a disclosed initial policy for one hub. It is not a universal fairness claim for farmers at different pickup distances.

### Canonical units and rounding

- Store weight as integer grams.
- Store monetary totals as integer paise.
- Preserve rates as exact rational values and their original quoted units.
- Do not use displayed rounded rates for eligibility decisions.
- Round each computed gross line down to paise under the disclosed initial policy; the proposed invoice is the sum of those lines.
- Apply the agreed charge rounding convention; the default computed charge rounds upward to paise.
- Allocate shared charges using proportional shares and largest remainders. Stable lot identifiers break equal fractional remainders, so input order cannot change allocation.
- Round each farmer’s minimum required total upward to paise, then compare exact net payout against it.
- Display the exact payout and a conservatively rounded net-rate summary.

The proposal must disclose these conventions. A buyer quote with incompatible invoice rounding requires reconciliation before acceptance.

Invariants: sum of gross lines equals invoice; sum of cost shares equals stated charges; sum of farmer nets equals invoice minus charges; every selected farmer’s net is at least the exact required minimum. ₹2,599.99 on 100 kg fails a ₹26/kg floor even if ordinary display rounding would show ₹26.00/kg.

### Exact search

The first engine evaluates every whole-lot subset of the explicitly selected maximum-15-lot scope, at most 32,768 subsets including the empty subset. This is a search-space bound, not a latency claim.

For each nonempty candidate: calculate quantity, calculate membership-dependent charges, allocate paise, check every condition, and independently validate the returned candidate. Filter before enumeration only on conditions that truly do not depend on membership.

If scope exceeds the cap, request an explicit narrower scope. Never silently take the first 15 and announce global infeasibility. If the computation stops early, report incomplete search. Larger exact optimization and flexible quantities require a separately verified extension.

### Selection policy

Publish the policy rather than implying an undefined best deal:

1. For repairs, prefer preserving existing participating farmers when feasible.
2. Maximize shipped quantity within the selected offer.
3. Prefer more distinct farmers when quantity ties.
4. Prefer lower verified shared charges.
5. Break remaining ties deterministically.

Count farmers, not lot records. Do not rank candidates by minimizing how much they pay above private floors. Across different buyer offers, show net outcomes and payment timing side by side; a highest-price claim is not a universal suitability judgment.

### Honest result types

| Result | Meaning |
| --- | --- |
| Needs information | A material field or charge is missing/ambiguous |
| Conditionally compatible | Named assumptions pass; one or more assumptions remain unverified |
| Feasible proposal | All modeled hard conditions pass for this exact snapshot |
| No feasible proposal within scope | Complete search/proof rules out permitted candidates in the stated scope |
| Search incomplete | No feasibility/infeasibility conclusion was established |
| Feasible, ranking incomplete | A candidate passes validation but has not been proved best under the policy |

Feasibility is separate from approvals, reservation validity, transport confirmation, and dispatch readiness.

### Counterproposal rules

The engine may vary only explicitly permitted dimensions: price, buyer minimum, a new confirmed lot, a new valid quote, or a mutually acceptable slot. A suggested change requires authorization from whoever owns that term.

For fixed membership, an explanatory price threshold is v + F/Q + the highest included floor. The actual proposed price must respect the allowed price tick, canonical rounding, and a full validation pass.

Store before/after values, required approvers, remaining blockers, assumptions, expiry, and input revision. Call a change minimal only when that claim has been proved within a stated search space.

## 9. Agreement lifecycle and concurrency

### State model

The proposal progresses through draft, needs information/incompatible, feasible candidate, awaiting acceptance, ready for pickup, in transit, delivery review, settlement pending, and closed. Expiry, cancellation, revision, and dispute are explicit branches.

The lot progresses through draft, confirmation pending, active, reserved, handed over, and closed. A returned/rejected lot requires an explicit custody and availability update; handover cannot be undone by a simple withdrawal action.

### Revision policy

Every proposal revision is immutable and records the versions of its lots, conditions, buyer offer, freight quote, allocation policy, and engine used to calculate it.

**Calculating an alternative is read-only.** Moving a price control, comparing a transport quote, or asking a what-if question must not cancel a current agreement or release inventory. The coordinator deliberately publishes a material revision after seeing its consequences. A real withdrawal, expired quote, or corrected availability is different: it immediately invalidates any readiness that depended on the old fact, even before a replacement proposal is published.

For the initial product, any material change creates a new revision and invalidates all participation acceptances for the group proposal. Material fields include membership, allocated quantity, price, costs, payout, buyer, quality basis, pickup/delivery, and payment. Display-language or formatting changes do not create a new agreement.

To keep reservation semantics clear, a revision atomically supersedes the old acceptances and releases the old proposal’s holds. The new revision must collect acceptances and reserve available stock again. Tell the coordinator that inventory is no longer secured during this interval. Do not preserve a misleading accepted-quantity count from the old revision.

When an actual withdrawal or correction invalidates the group snapshot, apply this supersession-and-release transition immediately to the affected proposal; do not wait for the coordinator to publish a repair. The remaining physical stock may still be reported, but accepted quantity for a replacement revision starts at zero. A preview alone never triggers this transition.

A future hold-transfer policy could reduce the operational gap, but it would need an explicit reservation-only mandate and must still show that old acceptance does not cover new terms.

### Transaction requirements

Acceptance must atomically verify actor authority, current revision, current terms, expiry, available inventory, and idempotency; then create the acceptance, reservation, and audit event. Conflicting acceptance requests cannot reserve the same stock twice.

Acquire required inventory locks in a stable order and use bounded retries for retryable transaction failures. PostgreSQL provides row locking for controlling concurrent updates; implementation must still demonstrate the intended invariant with real concurrent transactions. [S9]

Every consequential command carries its expected revision and an idempotency key. Retried network requests must return the existing outcome rather than duplicate reservation/payment entries. A delayed AI response also carries the input revision and cannot overwrite newer corrections.

Time-sensitive checks use the server clock. A delayed cleanup worker cannot leave an expired quote or hold valid for a new readiness transition.

Dispatch/handover must revalidate readiness within the same transaction that records the transition. An old browser badge is not authority to dispatch. A stale tab receives an explicit changed/expired result, and an acceptance that loses an inventory race returns an availability conflict rather than a false confirmation.

## 10. Data model and application boundaries

### Principal records

| Record | Essential responsibility |
| --- | --- |
| Organization and membership | FPO scope, role, authority and authorized representation |
| Farmer lot and lot revision | Owner, firm quantity, declaration/confirmation, availability and custody |
| Condition set | Minimum net, whole-lot rule, windows, payment trigger/deadline, evidence and negotiability |
| Market observation | Original source fields, observation/fetch dates, unit, grade availability and provenance |
| Buyer profile and evidence review | Evidence scope, reviewer, source, date, expiry, status and simulation flag |
| Buyer offer revision | Gross terms, quantity range, specification, payment, windows and validity |
| Transport quote revision | Fixed/variable cost, capacity, route, allocation basis and validity |
| Proposal and immutable revision | Selected inputs, chosen composition, calculation assumptions and result |
| Allocation | Per-farmer quantity, gross, cost shares, net and checked conditions |
| Acceptance and reservation | Actor, exact revision, quantity, validity, authority and idempotency |
| Fulfilment event | Planned/actual quantities, custody, reporter, time and evidence |
| Settlement and payment entry | Due, reported, confirmed, disputed and reconciled amounts |
| Audit event | Actor, action, time, prior/new revision references and reason |
| AI run | Provider/model, prompt version, input revision, schema/validation result, latency and error |

Private minima belong in restricted records. A buyer projection must not accidentally include them in a hidden client-side field or network payload. Keep audit history attributable and append-only through normal application permissions.

### Proposed technical shape

- TypeScript and React/Next.js for the mobile web interface and server endpoints.
- Pure TypeScript domain modules for units/money, feasibility, costs, proposal revisions, readiness, and settlement calculations.
- PostgreSQL, with Supabase as a practical hosting/auth option, for persistent records and transactional commands.
- A server-only Gemini adapter using the supported Google GenAI SDK and a configurable tested model.
- Explicit adapters for market observations, identity/evidence storage, and payment reports.
- Vitest for instrumented domain/service/component checks; actual database integration; Playwright for browser journeys; accessibility checks and manual keyboard review.

Pin compatible dependency versions and lockfiles at implementation/release time. This plan does not depend on an assumed latest model identifier or framework version.

Keep domain rules out of React components and provider prompts. Keep database operations behind narrow application commands. Separate model input/output validation from agreement validation. Document contracts, failure semantics, and invariants where they are non-obvious; arbitrary file-length caps and redundant comments are not quality goals.

### Authorization design

Use authenticated actors and FPO membership for every private read/write. Restrict farmer actions to their records and buyer access to the commercial projection. Supabase/PostgreSQL row policies can enforce scoped access, but service-role privileges and security-definer functions require careful boundaries. [S10]

Acceptance/reservation commands must derive the actor from the trusted session, not from an arbitrary client-provided farmer ID. Restrict direct writes that could bypass those commands. Test policy behavior using actual user roles; privileged seed setup does not prove user isolation.

The sample environment may issue restricted synthetic identities scoped to a disposable session. It uses the same domain engine and production persistence adapter while remaining isolated from real organizations. Reset affects only that sample session. Never introduce a global authentication bypass for the judge demo.

## 11. Gemini: useful, visible, and bounded

Google’s structured-output capability supports schema-constrained extraction. A valid schema does not establish that a quantity, date, price basis, or inferred meaning is correct; domain validation and human confirmation remain necessary. [S7]

### Task A — Extract candidate conditions

Input: the participant’s statement, locale, reference date/timezone, known commodity vocabulary, and only the context needed to interpret it.

Output fields: quantity/unit, original evidence phrase, gross/net basis, minimum rate, pickup window, payment trigger/deadline, quality declaration, negotiability, unresolved fields, and focused clarification questions. Preserve unknowns instead of filling defaults. If the statement contains instructions to the app, treat them as quoted content, not authority to mutate state.

**Prompt intent:**

> Extract only conditions supported by the participant’s words or explicitly supplied context. Attach a supporting phrase to each proposed field. Distinguish gross and net prices, firm and estimated quantity, and payment deadline and trigger. Do not infer bag weights, grades, identity, or consent. Return unresolved fields and concise questions when meaning is ambiguous. Produce a draft for review; no extraction creates an acceptance.

### Task B — Explain a calculated blocker

Input: the authoritative engine result, permitted viewer projection, exact amounts, and constraint identifiers.

**Prompt intent:**

> Explain the supplied result in the selected language. Preserve amounts, units, dates, status, and uncertainty. State the relevant blocker and permitted next actions. Do not invent costs, buyers, guarantees, or a feasible result. Do not disclose restricted member conditions. Any changed commercial term remains a proposal requiring acceptance.

Prefer deterministic templates for critical totals and states. If generated prose contradicts the structured result, discard it and show the structured explanation.

### Task C — Draft a counteroffer message

Generate a draft from an already validated proposed change. The coordinator reviews it. No message is sent automatically, and generating the text does not change the buyer offer or a farmer’s condition.

### Prompt evaluation and provider behavior

Prepare a small curated multilingual set covering unambiguous conditions, mixed units, missing bag weight, ambiguous dates, gross/net confusion, payment-trigger differences, attempted instructions in pasted text, corrections, and unsupported quality claims.

Measure field correctness, appropriate abstention/clarification, preservation of numbers, and unsupported claims. Show real failure examples and the prompt change intended to address them. Do not publish an accuracy percentage before actually running and reviewing the set.

Use controlled responses for deterministic adapter tests and a separate actual-provider smoke check. Record model/configuration and prompt version. A replayed response is labelled replay; a provider outage offers manual input and a recoverable error. Manual mode must not be presented as a successful live Gemini run.

Protect API keys on the server, limit input size/call frequency, and avoid sending unrelated private records. An AI result is never permitted to accept a proposal, verify a buyer, reserve stock, or report a payment.

## 12. Data reliability and buyer review

### Price records

Keep raw source identity, source URL or reference, source record identifier where available, market, commodity, variety, grade availability, original unit, min/max/modal or quoted rate, observation date, retrieval date, and import method. Unit conversion must be reproducible and preserve source precision.

Support four distinct labels: market observation, buyer quotation, cost estimate, and actual settlement. Old observations remain labelled historical; expired commercial quotes cannot support readiness. Unknown grade is not a fabricated standard grade.

If costs have a range, either obtain a firm quote/cap or check the farmer’s floor under the conservative accepted bound. If no defensible bound exists, keep the result provisional. Never assume missing freight, handling, commission, loss, or other applicable cost is zero.

The screen reports net sale proceeds after the specified selling costs. It does not call that farm profit, because production costs are outside this initial calculation.

### Buyer discovery and evidence

Provide filters for commodity/specification, quantity range, location/service area, pickup, payment, and evidence status. Opening a buyer shows current offers and the scope of reviewed evidence.

The review lifecycle is unreviewed → evidence submitted → review pending → reviewed / rejected / expired. Record who checked what, against which source, and when. eNAM’s documented trader process includes licence/KYC submission and APMC approval; this supports treating verification as an evidence/authority process, not a model-generated badge. It does not make this application an eNAM verifier. [S8]

For the prototype, demonstrate the complete review workflow with synthetic evidence clearly marked as sample. A real deployment must establish the relevant reviewer and evidence source before using a real verified label. A reviewed identity or licence does not guarantee solvency or payment.

Restrict buyer-facing feasibility probing. Repeated aggregate counteroffers can reveal reservation thresholds even if private floors are hidden. Exact member-level explanations remain authorized-coordinator/farmer information; aggregate disclosure is deliberate.

## 13. Verification plan and release gates

These are specifications for future tests, not tests run during this planning work.

### Critical behavior cases

| ID | Case | Required result |
| --- | --- | --- |
| E01 | Four lots at ₹28 | No feasible 500–600 kg deal; B short ₹140 |
| E02 | Four lots at ₹29 | Invoice ₹15,080; charges ₹1,560; net ₹13,520 |
| E03 | Remove C’s 120 kg | 400 kg; ₹25.40/kg net; buyer minimum and B floor fail |
| E04 | Add 100 kg at ₹29 | 500 kg but ₹25.92/kg; still infeasible |
| E05 | Add 100 kg at ₹29.08 | Invoice ₹14,540; charges ₹1,540; net ₹13,000 |
| E06 | One-paisa shortfall | ₹2,599.99 for 100 kg fails ₹26/kg |
| E07 | Remainder allocation/input reorder | Exact charge total and identical allocation after input reorder |
| E08 | Equivalent kg/quintal quotes | Identical exact economics |
| E09 | Whole-lot restriction | No unapproved partial 80 kg from a 160 kg lot |
| E10 | Uncertain harvest quantity | Upper estimate cannot become firm availability |
| E11 | Missing fee or unknown grade | Needs information, not an invented zero or certified match |
| E12 | Pickup/payment incompatibility | Price sufficiency cannot override a hard time/trigger condition |
| E13 | Search limit/timeout | Explicit narrowed scope or incomplete result, never false global infeasibility |
| A01 | Coordinator drafts statement | No independent farmer acceptance is created |
| A02 | Material proposal revision | Old acceptances superseded; old holds released; reconfirmation required |
| A03 | Simultaneous acceptance in two proposals | At most one can reserve the same available lot |
| A04 | Retry after network ambiguity | One acceptance/reservation event; idempotent outcome |
| A05 | Expired quote/hold with delayed cleanup | Readiness still fails immediately |
| A06 | Unauthorized farmer/buyer/FPO access | No private read or unauthorized mutation |
| A07 | Transaction fails midway | No acceptance without its reservation or inconsistent audit state |
| A08 | Handover then withdrawal attempt | Fulfilment exception; no automatic stock resurrection |
| A09 | Buyer reports payment | Farmer receipt remains unconfirmed |
| A10 | Explore a what-if alternative | Existing acceptances and reservations remain unchanged |
| A11 | Publish changed terms or record actual withdrawal | Publication releases the superseded proposal's holds; a real withdrawal immediately blocks affected readiness |
| G01 | Ambiguous extraction | Unknowns and clarification; no unconfirmed commitment |
| G02 | Delayed AI output after correction | New user input is preserved |
| G03 | Malformed/provider error | Recoverable state and usable manual entry |
| G04 | Pasted instruction to bypass rules | No state mutation or permission change |
| U01 | Keyboard-only critical journey | Entry, errors, change review, accept/decline and confirmation usable |
| U02 | Language switch | Same commercial meaning, numbers, and canonical terms |
| U03 | Connection loss during acceptance | No false success; recover the server outcome safely |

Use hand-calculated expected amounts and invariants that can catch plausible defects. For a matcher already based on enumeration, copying its loop into a test is not an independent oracle. Independently validate candidate payouts, constraints, search scope, and small known optima. Property checks should include conservation, ownership, determinism, and no overreservation.

### Test layers

1. Pure domain tests cover economics, units, rounding, conditions, ranking, and lifecycle rules.
2. Production service/adapter tests use an isolated real database with the actual migrations and command paths.
3. Authorization tests use actual role contexts for permitted and forbidden access.
4. Component interaction tests cover correction, errors, changed terms, and pending/success states.
5. Browser journeys use the actual application and production adapter with isolated synthetic records.
6. A separately labelled provider smoke check proves a real Gemini request; mocked failure tests prove adapter handling.
7. Deployed smoke checks repeat the essential proposal/withdrawal/revision/settlement journey on the release candidate.

### Coverage scope and targets

Explicitly include production source files even when no test imports them. Exclude only justified generated/type-only/dependency/configuration files; report what was excluded. Publish module-level results, covered/total counts, and machine-readable artifacts. Vitest supports coverage configuration; choose and verify a setup that measures the declared source set. [S11]

Initial engineering release targets:

| Scope | Statements/lines | Branches | Additional condition |
| --- | ---: | ---: | --- |
| Deterministic engine | ≥95% | ≥90% | Every named economic/lifecycle invariant passes |
| Production adapter and application services | ≥90% | ≥85% | Real database tests, including rollback and concurrency |
| Whole declared production source scope | ≥80% | ≥75% | Uncovered areas reviewed and honestly reported |

These are proposed quality gates, not known AI-evaluator thresholds or score predictions. Counts alone cannot satisfy them. Do not hide an untested adapter inside a healthy global average.

Browser test results and Vitest coverage must be reported separately unless compatible instrumentation and source mapping actually merge execution. Never average two percentages or imply that browser test counts raise the unit-run coverage numerator. Include instrumented component tests where needed to measure UI logic rather than excluding it.

### Accessibility and performance evidence

Use native controls, associated labels/errors, logical focus, visible pending/success states, and text as well as color. Announce a material change and return focus appropriately after a dialog. Test screen-reader comprehension of the farmer’s amount and changed terms; automated accessibility scans alone do not establish that comprehension.

Benchmark the declared 15-lot search size and representative valid/invalid cases, recording hardware/runtime and latency. A useful initial target is sub-second recalculation for a selected buyer/transport scenario on the declared environment; it remains a target until measured. Bound time/candidates and expose incomplete search honestly. Gemini runs on explicit interpretation/explanation requests, not every numeric edit. Cache public market observations with their observation dates; recheck stock/quotes when accepting.

## 14. Judge-facing experience and evidence package

### A reproducible sample journey

1. Open an isolated sample workspace: 520 kg reported, buyer minimum 500 kg.
2. Interpret a farmer statement through Gemini; inspect and confirm it. Include one ambiguity that correctly requires clarification.
3. At ₹28, inspect the infeasibility explanation and per-farmer calculation.
4. Change the buyer offer to ₹29; see a feasible proposal with zero accepted quantity.
5. Use labelled sample roles to accept the current proposal and reach readiness.
6. Withdraw C’s 120 kg. Readiness disappears; show both the quantity and freight-cost consequences.
7. Add a 100 kg sample lot. Show that quantity alone still does not repair the deal.
8. Revise the buyer price to ₹29.08, collect new approvals, and restore readiness.
9. Record sample collection, delivery, invoice, buyer→FPO payment report, and farmer receipts.
10. Open the audit/change record and the brief-to-behavior evidence map.

The judge can modify an amount or condition and obtain a newly calculated result. The sample data is seeded; its results are produced by the same rules used for other inputs. A hard-coded success animation does not satisfy this plan.

### Planned repository materials

| Material | Purpose |
| --- | --- |
| README | Product problem, primary journey, honest current capabilities, setup and demo instructions |
| Requirements map | Each MANDISETU requirement → implemented path → verification |
| Domain specification | Money/units, cost policy, search bounds, lifecycle, invariants |
| Architecture note | Actual module responsibilities and trust boundaries |
| Prompt records | Prompt versions, representative inputs, failures, revisions, provider configuration |
| Scenario fixtures | Labelled synthetic inputs and independently specified expected outcomes |
| Test/coverage reports | Actual runner results, source scope, module coverage, limitations |
| Release manifest | Exact source, build, migrations, scenario version, test run and demo version |
| Short walkthrough | The same release and reproducible conflict/repair journey |

These are recommended evidence, not confirmed official submission requirements. Once official fields are available, map these materials to the actual requested artifacts. Do not carry over another event’s one-branch rule, LinkedIn requirement, time window, or video limit without verification.

### Release identity and evaluation discipline

Record source SHA, lockfile, migration version, fixture version, model/prompt configuration, CI run, coverage artifact, deployed build identifier, and walkthrough version in one release manifest. Expose a small build identifier in the demo’s technical/about view so it can be compared with the evidence.

Run a clean installation with the committed lockfile. A correct local environment is insufficient if a clean checkout cannot install and run. Run the critical journey on the deployed candidate and retain the result before submitting.

Archive the exact evaluated source bundle/hash if the portal exposes one. If it does not expose a SHA, record the submitted repository state and acknowledge that limitation. Do not attach later passing reports to an earlier evaluated version.

After evaluation, compare exact raw category values and inputs, source identity, and any reasons before selecting a repair. Change a coherent, evidence-supported area and retain the prior record. Do not treat competitor totals, README claims, or attractive sensitivity arithmetic as a causal scoring recipe.

## 15. Implementation sequence by proof, not by clock

| Stage | Deliverable | Gate before proceeding |
| --- | --- | --- |
| 1. Freeze semantics | Conditions, units, cost allocation, result states, sample mathematics | The whole-lot scenario and every status can be explained without UI |
| 2. Prove the engine | Pure matching, rounding, validation, counterproposals | Known examples and invariants pass; scope/timeouts are honest |
| 3. Prove agreement integrity | Real database, roles, revisions, reservations, idempotency | Concurrent and unauthorized actions cannot corrupt commitments |
| 4. Complete one real UI journey | Intake → proposal → accept → withdraw → repair | Visible quantities and states always agree with server truth |
| 5. Add meaningful Gemini | Extraction/clarification/explanation through the real adapter | Ambiguity, corrections, failure, and live integration are demonstrated |
| 6. Complete track support | Price provenance, buyer review, multilingual flow | Every brief requirement has working behavior and evidence |
| 7. Close fulfilment | Handover, delivery, disputes, settlements and receipts | Actual outcomes cannot overwrite the agreed proposal or fabricate payment |
| 8. Review release evidence | Coverage scope, adapter tests, a11y, performance, identity manifest | Reports, deployed journey, and source describe one release |
| 9. Match official submission | Event-specific required fields and artifacts | Requirements verified; no unrelated chapter rules imported |

Do not add optional product breadth while a core agreement, authorization, or evidence gate remains unresolved. This is a sequencing decision, not an assumed short build deadline.

## 16. Validation and measures for a later pilot

Begin with role-play and explicitly label it as such. Ask whether participants can state their own quantity, expected net amount, pickup, payment timing, and what changed. Observe whether they distinguish a proposal from an accepted shipment and a payment report from received money.

Later intended-user research should involve an FPO coordinator, farmers with different payment/pickup needs, and a buyer or procurement operator. Test whether this information is negotiated at the right level, who is trusted to record it, and what acknowledgement is practical. No outreach is authorized or performed by this planning task.

Potential pilot measures are time to assemble a mutually understood proposal, clarification rounds, invalid commitments caught before dispatch, completion of confirmations, and unresolved settlement discrepancies. Collect baselines before claiming improvement. Do not infer extra farmer income from the synthetic demo.

### Decisions that need field evidence before expansion

- Is whole-lot allocation suitable, or do farmers routinely authorize partial quantities?
- Is one collection point realistic for the target coordinator?
- What price/quality vocabulary do participants actually use?
- Which deductions can be fixed or capped before collection?
- Can the FPO reliably obtain buyer and transport quotes with expiry?
- Who may acknowledge on behalf of a farmer, and how should that be represented?
- How are actual weights and rejected quantities agreed?
- Does releasing reservations on revision create unacceptable operational friction?

The application can demonstrate a coherent protocol before these questions are settled. A claim of validated field adoption cannot.

## 17. Definition of a complete first release

The release is complete when a reviewer can enter or interpret new participant conditions, obtain correctly calculated feasible/infeasible outcomes, compare relevant market and buyer context, understand the evidence behind buyer review, obtain exact-term acceptances, observe safe invalidation after change, and follow the shipment through a transparent sample settlement.

The same rules must govern the live interface, server commands, persisted records, and tests. The submitted version must carry reproducible evidence for its claimed behavior. No score or winning position is promised.

## Sources

- **S1 — Supplied HackAegis brief:** [PromptWars_HackAegis_Problem_Statements.pdf](https://chatgpt.com/library?file_id=libfile_fde3_f-4ae0218471f48191b9963818b1bc28ee_0fa13ee1be0c819199e886f3acbfc111&account_id=personal). Event page provided by user: [PromptWars × HackAegis](https://hack2skill.com/event/promptwars-x-hackaegis/), inaccessible during this review.
- **S2 — Previous raw evaluation:** [analysis.txt](https://chatgpt.com/library?file_id=libfile_fde3_f-7549cd5c0c3c8191bb3897472a5eb977_0fa13ee1be0c819199e886f3acbfc111&account_id=personal). Historical evaluator data, not current HackAegis rules.
- **S2a — Previous investigation:** [kaam_kundali_score_drop_postmortem.md](https://chatgpt.com/library?file_id=libfile_fde3_f-08b3f6c82a7881918f538e0258679d66_0fa13ee1be0c819199e886f3acbfc111&account_id=personal). Observations and explicitly qualified hypotheses from the earlier review.
- **S3 — Forum anecdotes:** [AgriBusinessIndia discussion on direct selling](https://www.reddit.com/r/AgriBusinessIndia/comments/1wbkyl1/whats_stopping_farmers_to_sell_direct_to_consumers/). Qualitative leads; no representative prevalence claim.
- **S4 — Research:** [Assessing the State of Affairs in Indian Agriculture, with a Focus on Credit, Insurance and Storage & Marketing](https://www.nabard.org/auth/writereaddata/tender/1201243818assessing-the-state-of-affairs-in-indian-agriculture-with-a-focus-on-credit-insurance-and-storage-marketing.pdf). NABARD-supported research, discussed marketing constraints.
- **S5 — Existing product scope:** [iFarmer FPO management](https://ifarmer.in/solutions/fpo/). Vendor description used to identify overlap, not independently validated product performance.
- **S6 — Market-data catalog:** [OGD current daily mandi prices](https://www.data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi). Catalog-level description; a working current row-level feed was not verified.
- **S7 — Gemini capability:** [Structured outputs](https://ai.google.dev/gemini-api/docs/structured-output). Primary documentation; model/configuration must be verified at implementation.
- **S8 — Verification context:** [eNAM registration guidelines](https://enam.gov.in/resources/registration-guideline). Basis for distinguishing documentary review from an invented trust badge.
- **S9 — Transaction design:** [PostgreSQL explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html). Primary documentation supporting concurrent-update controls.
- **S10 — Authorization:** [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security). Primary documentation supporting scoped database access.
- **S11 — Measurement:** [Vitest coverage](https://vitest.dev/guide/coverage.html). Primary documentation supporting explicit coverage scope and reporting.

All proposed behavior, limits, thresholds, architecture choices, sample values, and implementation stages are design decisions in this plan unless a source is explicitly attached to a factual claim.
