"use client";

import { T } from "./language";

import { useState } from "react";
import { ArrowRight, Calculator, CircleCheck, ClipboardCheck, PackageCheck, Truck } from "lucide-react";
import { MAX_LOTS } from "../domain/engine";
import type { Allocation, Blocker, SearchResult } from "../domain/engine";
import { netRatePaise } from "../domain/money";
import type { Preview } from "../server/agreements";
import type { CommercialValue, RevisionView } from "../server/agreement-review";
import type { AgreementView, Board } from "../server/board";
import type { Selection } from "../server/contracts";
import { request } from "./client";
import type { Send } from "./client";
import { dateTime, kg, rateLabel, rupees } from "./format";
import { OfferForm, QuoteForm } from "./forms";
import { GeminiRecommendation } from "./ai";
import { useLanguage } from "./language";

export const stageNames = {
  "awaiting-approval": "Awaiting approvals", "awaiting-booking": "Awaiting transport confirmation",
  "ready": "Ready for pickup", "invalid": "Needs a new revision", "blocked": "Readiness blocked",
  "open": "Open", "in_transit": "In transit", "settling": "Settlement in progress", "closed": "Closed",
} as const;

const calculationTitles = {
  feasible: "Feasible proposal",
  infeasible: "No feasible proposal in this scope",
  "needs-information": "More information is needed",
  incomplete: "Calculation incomplete",
  "feasible-ranking-incomplete": "Feasible composition found, ranking incomplete",
} satisfies Record<SearchResult["status"], string>;

export function Qty({ grams }: { grams: number }) {
  return <>{kg(grams)} <span className="unit">kg</span></>;
}

function nameOf(board: Board, id: string) {
  return board.people.find(person => person.id === id)?.name ?? "Member";
}

function formatCommercial(term: CommercialValue, t: ReturnType<typeof useLanguage>["t"]) {
  switch (term.kind) {
    case "text": return term.value;
    case "money": return rupees(term.value);
    case "mass": return `${kg(term.value)} kg`;
    case "rate": return rateLabel(term.value);
    case "time": return dateTime(term.value);
    case "payment": return t("Within {hours} h of {trigger}", { hours: term.value.hours,
      trigger: t(term.value.trigger === "delivery" ? "Recorded delivery" : "Buyer acceptance of delivered goods") });
  }
}

function RevisionChanges({ revision }: { revision: RevisionView }) {
  const { t } = useLanguage();
  if (!revision.changes.length && !revision.compositionChanged) return null;
  return <ul>
    {revision.compositionChanged && <li><T>Whole-lot composition changed.</T></li>}
    {revision.changes.map(change => <li key={change.label}>
      {t("{term} changed from {before} to {after}", { term: t(change.label),
        before: formatCommercial(change.before, t), after: formatCommercial(change.after, t) })}
    </li>)}
  </ul>;
}

function displayBlocker(blocker: Blocker, board: Board, t: ReturnType<typeof useLanguage>["t"]) {
  const lot = board.lots.find(item => item.id === blocker.lotId);
  const farmer = lot ? nameOf(board, lot.farmer_id) : "A farmer";
  switch (blocker.code) {
    case "minimum": return t("{weight} kg below the buyer minimum", { weight: kg(blocker.difference ?? 0) });
    case "maximum": return t("Shipment exceeds the buyer maximum");
    case "capacity": return t("Shipment exceeds carrier capacity");
    case "farmer-floor": return t("{name} is {amount} below their minimum net proceeds", { name: farmer, amount: rupees(blocker.difference ?? 0) });
    case "quality": return t("{name} has a different quality specification", { name: farmer });
    case "hub": return t("The collection hubs do not match");
    case "pickup": return t("The pickup window is unavailable");
    case "payment": return t("{name} has incompatible payment terms", { name: farmer });
    case "expired": return t("A buyer offer or freight quote expired");
    case "scope": return t("Select at most 15 lots");
    case "missing": return t("Select confirmed stock, an offer, and a quote");
  }
}

export function Allocations({ allocations, board }: { allocations: Allocation[]; board: Board }) {
  const { t } = useLanguage();
  if (!allocations.length) return null;
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={t("Farmer payout breakdown")}>
    <table><thead><tr><th scope="col"><T>Farmer</T></th><th scope="col"><T>Weight</T></th><th scope="col"><T>Net due</T></th>
      <th scope="col"><T>Gross</T></th><th scope="col"><T>Charges</T></th><th scope="col"><T>Minimum</T></th></tr></thead>
      <tbody>{allocations.map(row => <tr key={row.lotId}>
        <th scope="row">{nameOf(board, row.farmerId)}</th><td><Qty grams={row.grams} /></td>
        <td className={row.netPaise < row.floorPaise ? "negative" : "sum"}>{rupees(row.netPaise)}</td>
        <td>{rupees(row.grossPaise)}</td><td>{rupees(row.chargePaise)}</td>
        <td>{rupees(row.floorPaise)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ProposalBuilder({ board, busy, send, revision }: {
  board: Board; busy: boolean; send: Send; revision?: AgreementView;
}) {
  const { t } = useLanguage();
  const [offerId, setOfferId] = useState(revision?.offer.id ?? board.offers[0]?.id ?? "");
  const [quoteId, setQuoteId] = useState(board.quotes[0]?.id ?? "");
  const [excluded, setExcluded] = useState<string[]>([]);
  const [calculation, setCalculation] = useState<{ preview: Preview; selection: Selection; key: string }>();
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState("");
  const scope = board.lots.filter(lot => lot.state === "active" && (!lot.held_by || lot.held_by === revision?.id))
    .sort((a, b) => nameOf(board, a.farmer_id).localeCompare(nameOf(board, b.farmer_id)));
  const included = scope.filter(lot => !excluded.includes(lot.id));
  const lotIds = included.map(lot => lot.id);
  const selection: Selection = { offerId, quoteId, lotIds, agreementId: revision?.id, version: revision?.version };
  const key = JSON.stringify({ selection, versions: included.map(lot => lot.version) });
  const shown = calculation?.key === key ? calculation : undefined;
  const couldCalculate = lotIds.length > 0 && lotIds.length <= MAX_LOTS && offerId && quoteId;
  const candidate = shown?.preview.result.candidate;
  const result = shown?.preview.result;
  const feasible = result?.status === "feasible";
  const offer = board.offers.find(offer => offer.id === offerId);
  const quote = board.quotes.find(quote => quote.id === quoteId);

  function clearCalculation() {
    setCalculation(undefined);
    setError("");
  }

  async function calculate(exactLotIds?: string[]) {
    setCalculating(true);
    clearCalculation();
    try {
      const terms = { ...selection, exactLotIds };
      const preview = await request<Preview>({ action: "preview", selection: terms });
      setCalculation({ preview, selection: terms, key });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not calculate this proposal.");
    } finally { setCalculating(false); }
  }

  return <div className="builder">
    <div className="columns">
      <section className="panel">
        <div className="panel-header"><div className="icon-box"><Truck size={20} /></div>
          <div><h2>{revision ? t("Revise shipment · v{version}", { version: revision.version }) : t("Buyer and freight terms")}</h2>
            <p><T>Select an offer, carrier, and whole lots.</T></p></div>
        </div>
        <div className="form-grid terms-select">
          <label className="field"><span><T>Buyer offer</T></span>
            <select value={offerId} onChange={event => { setOfferId(event.target.value); clearCalculation(); }} disabled={calculating}>
              <option value="" disabled><T>Select an offer</T></option>
              {board.offers.map(row => <option key={row.id} value={row.id}>{row.terms.name}</option>)}
            </select>
          </label>
          <label className="field"><span><T>Freight quote</T></span>
            <select value={quoteId} onChange={event => { setQuoteId(event.target.value); clearCalculation(); }} disabled={calculating}>
              <option value="" disabled><T>Select a quote</T></option>
              {board.quotes.map(row => <option key={row.id} value={row.id}>{row.terms.carrier}</option>)}
            </select>
          </label>
        </div>
        <dl className="term-list">
          {offer && <><div><dt><T>Buyer quantity</T></dt><dd>{kg(offer.terms.minGrams)}–{kg(offer.terms.maxGrams)} kg</dd></div>
            <div><dt><T>Pickup (IST)</T></dt><dd>{dateTime(offer.terms.pickupAt)}</dd></div></>}
          {quote && <div><dt><T>Freight and handling</T></dt><dd>{rupees(quote.terms.fixedPaise)} + {rateLabel(quote.terms.handling)}</dd></div>}
        </dl>
        <OfferForm board={board} busy={busy} send={send} />
        <QuoteForm board={board} busy={busy} send={send} />
      </section>
      <section className="panel">
        <div className="panel-header"><div className="icon-box"><PackageCheck size={20} /></div><div>
          <h2><T>Eligible whole lots</T></h2><p>{t("{count} selected · up to {limit} lots", { count: lotIds.length, limit: MAX_LOTS })}</p>
        </div></div>
        <fieldset disabled={calculating} className="scope">
          <legend className="sr-only"><T>Lots in proposal scope</T></legend>
          {scope.map(lot => <label key={lot.id}><input type="checkbox" checked={!excluded.includes(lot.id)}
            onChange={event => {
              setExcluded(old => event.target.checked ? old.filter(id => id !== lot.id) : [...old, lot.id]);
              clearCalculation();
            }} />
            <span>{nameOf(board, lot.farmer_id)}</span><strong><Qty grams={lot.terms.grams} /></strong>
          </label>)}
          {!scope.length && <p><T>Confirm available stock in Produce lots.</T></p>}
        </fieldset>
        <button className="button primary" onClick={() => void calculate()} disabled={!couldCalculate || calculating || busy}>
          <Calculator size={17} /> {t(calculating ? "Calculating…" : "Calculate proposal")}
        </button>
        {error && <p className="error-inline" role="alert">{t(error)}</p>}
      </section>
    </div>
    {result && <section className="panel analysis-panel" aria-label={t("Calculation result")}>
      <div className="panel-header spread"><div><h2>{t(calculationTitles[result.status])}</h2>
        <p>{t("{count} whole-lot combinations checked", { count: result.searched })}</p></div>
        <span className={`pill ${feasible ? "good" : "caution"}`}>{t(feasible ? "Feasible" : "Action needed")}</span>
      </div>
      <div className="calculation-facts">
        <div><span><T>Reported stock</T></span><strong><Qty grams={result.reportedGrams} /></strong></div>
        <div><span><T>Candidate-compatible</T></span><strong><Qty grams={result.compatibleGrams} /></strong></div>
        <div><span>{t(feasible ? "Estimated net" : "Diagnostic net")}</span>
          <strong>{candidate ? rupees(candidate.netPaise) : "—"}</strong>
          {candidate && <small>{rupees(netRatePaise(candidate.netPaise, candidate.grams))}/kg</small>}
        </div>
      </div>
      {result.blockers.length > 0 && <ul className="blockers">{result.blockers.map((blocker, index) =>
        <li key={index}>{displayBlocker(blocker, board, t)}</li>)}</ul>}
      {result.repairRate && <p className="repair">{t("Compare a buyer offer of {rate} or higher for these lots.", { rate: rateLabel(result.repairRate) })}</p>}
      {candidate && <Allocations allocations={candidate.allocations} board={board} />}
      {result.alternatives.length > 0 && <details className="entry-form"><summary><T>Other feasible compositions</T></summary>
        <div className="actions">{result.alternatives.map(alternative => <button key={alternative.allocations.map(row => row.lotId).join(",")}
          className="button secondary" disabled={calculating} onClick={() => void calculate(alternative.allocations.map(row => row.lotId))}>
          <Qty grams={alternative.grams} /> · {rupees(alternative.netPaise)}
        </button>)}</div>
      </details>}
      {shown && <GeminiRecommendation key={shown.preview.fingerprint} selection={shown.selection} fingerprint={shown.preview.fingerprint} />}
      {feasible && shown && <button className="button primary" disabled={busy} onClick={() => {
        void send({ type: "publish", selection: shown.selection, fingerprint: shown.preview.fingerprint });
      }}><T>Publish for acceptance</T> <ArrowRight size={17} /></button>}
    </section>}
  </div>;
}

export function AgreementPanel({ board, agreement, send, busy, onRevise }: {
  board: Board; agreement: AgreementView; send: Send; busy: boolean; onRevise: () => void;
}) {
  const { t } = useLanguage();
  const { ready, candidate, offer, version } = agreement;
  const context = { agreementId: agreement.id, version };
  const isStaff = board.actor.role === "coordinator";
  const canAccept = agreement.state === "open" && (board.actor.role === "farmer" || board.actor.role === "buyer");
  const didAccept = ready.acceptedIds.includes(board.actor.id);
  const positive = ready.status === "ready" || ready.status === "closed";
  const currentRevision = agreement.history[0];
  return <section className="panel agreement">
    <div className="panel-header spread"><div className="group"><div className="icon-box"><ClipboardCheck size={20} /></div>
      <div><h2>{offer.name}</h2><p>{t("Proposal version {version}", { version })} · {offer.quality}</p></div></div>
      <span className={`pill ${positive ? "good" : ready.status === "invalid" ? "caution" : ""}`}>{t(stageNames[ready.status])}</span>
    </div>
    <div className="calculation-facts">
      <div><span>{t(board.actor.role === "farmer" ? "Your proposed quantity" : "Proposed shipment")}</span>
        <strong><Qty grams={agreement.review.grams} /></strong></div>
      <div><span><T>Accepted quantity</T></span><strong><Qty grams={ready.acceptedGrams} /></strong></div>
      <div><span>{t(agreement.review.headline.label)}</span><strong>{rupees(agreement.review.headline.paise)}</strong></div>
    </div>
    <dl className="term-list">
      {agreement.review.facts.filter(item => item.label !== agreement.review.headline.label)
        .map(item => <div key={item.label}><dt>{t(item.label)}</dt><dd>{formatCommercial(item.value, t)}</dd></div>)}
      {ready.booking && !ready.booking.cancelled_at && <div><dt><T>Confirmed booking</T></dt><dd>{ready.booking.reference}</dd></div>}
    </dl>
    {ready.status === "blocked" && <ul className="blockers">{ready.reasons.map((reason, index) => <li key={index}>
      {reason === "buyer-review" ? t("Current buyer evidence review is required.") : displayBlocker({ code: reason as Blocker["code"] }, board, t)}
    </li>)}</ul>}
    <Allocations allocations={candidate.allocations} board={board} />
    {currentRevision && (currentRevision.changes.length || currentRevision.compositionChanged) ? <section className="agreement-changes">
      <h3><T>Changes in this revision</T></h3><RevisionChanges revision={currentRevision} />
    </section> : null}
    {isStaff && agreement.state === "open" && <div className="approval-list" aria-label="Approvals">
      {[...new Set([...candidate.allocations.map(row => row.farmerId), offer.buyerId])].map(id =>
        <span className={`pill ${ready.acceptedIds.includes(id) ? "good" : ""}`} key={id}>
          {ready.acceptedIds.includes(id) && <CircleCheck size={13} />} {nameOf(board, id)}
        </span>)}
    </div>}
    {canAccept && <div className="actions">
      {didAccept ? <span className="pill good"><CircleCheck size={14} /> <T>Acceptance recorded</T></span>
        : <button className="button primary" disabled={busy} onClick={() => void send({ type: "accept", ...context })}><T>Accept these terms</T></button>}
      {!didAccept && <button className="button secondary" disabled={busy} onClick={() => void send({ type: "decline", ...context })}><T>Decline</T></button>}
    </div>}
    {isStaff && ["open", "invalid"].includes(agreement.state) && <div className="actions">
      <button className="button secondary" disabled={busy} onClick={onRevise}><T>Preview revised terms</T></button>
      {ready.status === "ready" && <button className="button secondary" disabled={busy}
        onClick={() => void send({ type: "cancelBooking", ...context })}><T>Cancel carrier booking</T></button>}
    </div>}
    {isStaff && ready.status === "awaiting-booking" && <form className="inline-form" onSubmit={event => {
      event.preventDefault();
      const reference = String(new FormData(event.currentTarget).get("reference"));
      void send({ type: "book", reference, ...context });
    }}>
      <label className="field"><span><T>Carrier booking reference</T></span><input name="reference" required maxLength={250} placeholder="Booking ID or confirmation reference" /></label>
      <button className="button primary" disabled={busy}><Truck size={17} /> <T>Confirm carrier booking</T></button>
    </form>}
    {agreement.history.length > 1 && <details className="entry-form"><summary><T>Revision history</T></summary>
      <ul>{agreement.history.map(item => <li key={item.version}>
        <T>Version</T> {item.version} · {kg(item.grams)} kg · {rateLabel(item.rate)}
        {item.version !== version && <RevisionChanges revision={item} />}
      </li>)}</ul>
    </details>}
  </section>;
}
