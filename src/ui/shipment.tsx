"use client";

import { useState } from "react";
import { ArrowRight, Calculator, CircleCheck, ClipboardCheck, PackageCheck, Truck } from "lucide-react";
import { MAX_LOTS } from "../domain/engine";
import type { Allocation, Blocker } from "../domain/engine";
import { netRatePaise } from "../domain/money";
import type { Preview } from "../server/agreements";
import type { AgreementView, Board } from "../server/board";
import type { Selection } from "../server/contracts";
import { request } from "./client";
import type { Send } from "./client";
import { dateTime, kg, rateLabel, rupees } from "./format";
import { OfferForm, QuoteForm } from "./forms";

export const stageNames = {
  "awaiting-approval": "Awaiting approvals", "awaiting-booking": "Awaiting transport confirmation",
  "ready": "Ready for pickup", "invalid": "Needs a new revision", "blocked": "Readiness blocked",
  "open": "Open", "in_transit": "In transit", "settling": "Settlement in progress", "closed": "Closed",
} as const;

export function Qty({ grams }: { grams: number }) {
  return <>{kg(grams)} <span className="unit">kg</span></>;
}

function nameOf(board: Board, id: string) {
  return board.people.find(person => person.id === id)?.name ?? "Member";
}

function displayBlocker(blocker: Blocker, board: Board) {
  const lot = board.lots.find(item => item.id === blocker.lotId);
  const farmer = lot ? nameOf(board, lot.farmer_id) : "A farmer";
  switch (blocker.code) {
    case "minimum": return `${kg(blocker.difference ?? 0)} kg below the buyer minimum`;
    case "maximum": return "Shipment exceeds the buyer maximum";
    case "capacity": return "Shipment exceeds carrier capacity";
    case "farmer-floor": return `${farmer} is ${rupees(blocker.difference ?? 0)} below their minimum net proceeds`;
    case "quality": return `${farmer} has a different quality specification`;
    case "hub": return "The collection hubs do not match";
    case "pickup": return "The pickup window is unavailable";
    case "payment": return `${farmer} has incompatible payment terms`;
    case "expired": return "A buyer offer or freight quote expired";
    case "scope": return "Select at most 15 lots";
    case "missing": return "Select confirmed stock, an offer, and a quote";
  }
}

export function Allocations({ allocations, board }: { allocations: Allocation[]; board: Board }) {
  if (!allocations.length) return null;
  return <div className="table-scroll">
    <table><thead><tr><th scope="col">Farmer</th><th scope="col">Weight</th><th scope="col">Gross</th>
      <th scope="col">Charges</th><th scope="col">Net due</th><th scope="col">Minimum</th></tr></thead>
      <tbody>{allocations.map(row => <tr key={row.lotId}>
        <th scope="row">{nameOf(board, row.farmerId)}</th><td><Qty grams={row.grams} /></td>
        <td>{rupees(row.grossPaise)}</td><td>{rupees(row.chargePaise)}</td>
        <td className={row.netPaise < row.floorPaise ? "negative" : "sum"}>{rupees(row.netPaise)}</td>
        <td>{rupees(row.floorPaise)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ProposalBuilder({ board, busy, send, revision, onPublished }: {
  board: Board; busy: boolean; send: Send; revision?: AgreementView; onPublished: () => void;
}) {
  const [offerId, setOfferId] = useState(revision?.offer.id ?? board.offers[0]?.id ?? "");
  const [quoteId, setQuoteId] = useState(board.quotes[0]?.id ?? "");
  const [excluded, setExcluded] = useState<string[]>([]);
  const [calculation, setCalculation] = useState<{ preview: Preview; selection: Selection; key: string }>();
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState("");
  const scope = board.lots.filter(lot => lot.state === "active" && (!lot.held_by || lot.held_by === revision?.id))
    .sort((a, b) => nameOf(board, a.farmer_id).localeCompare(nameOf(board, b.farmer_id)));
  const lotIds = scope.filter(lot => !excluded.includes(lot.id)).map(lot => lot.id);
  const selection: Selection = { offerId, quoteId, lotIds, agreementId: revision?.id, version: revision?.version };
  const key = JSON.stringify(selection);
  const shown = calculation?.key === key ? calculation : undefined;
  const couldCalculate = lotIds.length > 0 && lotIds.length <= MAX_LOTS && offerId && quoteId;
  const candidate = shown?.preview.result.candidate;
  const result = shown?.preview.result;
  const feasible = result?.status === "feasible";
  const offer = board.offers.find(offer => offer.id === offerId);
  const quote = board.quotes.find(quote => quote.id === quoteId);

  async function calculate(exactLotIds?: string[]) {
    setCalculating(true);
    setError("");
    setCalculation(undefined);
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
          <div><h2>{revision ? `Revise shipment · v${revision.version}` : "Buyer and freight terms"}</h2>
            <p>Select an offer, carrier, and whole lots.</p></div>
        </div>
        <div className="form-grid terms-select">
          <label className="field"><span>Buyer offer</span>
            <select value={offerId} onChange={event => setOfferId(event.target.value)} disabled={calculating}>
              <option value="" disabled>Select an offer</option>
              {board.offers.map(row => <option key={row.id} value={row.id}>{row.terms.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Freight quote</span>
            <select value={quoteId} onChange={event => setQuoteId(event.target.value)} disabled={calculating}>
              <option value="" disabled>Select a quote</option>
              {board.quotes.map(row => <option key={row.id} value={row.id}>{row.terms.carrier}</option>)}
            </select>
          </label>
        </div>
        <dl className="term-list">
          {offer && <><div><dt>Buyer quantity</dt><dd>{kg(offer.terms.minGrams)}–{kg(offer.terms.maxGrams)} kg</dd></div>
            <div><dt>Pickup (IST)</dt><dd>{dateTime(offer.terms.pickupAt)}</dd></div></>}
          {quote && <div><dt>Freight and handling</dt><dd>{rupees(quote.terms.fixedPaise)} + {rateLabel(quote.terms.handling)}</dd></div>}
        </dl>
        <OfferForm board={board} busy={busy} send={send} />
        <QuoteForm board={board} busy={busy} send={send} />
      </section>
      <section className="panel">
        <div className="panel-header"><div className="icon-box"><PackageCheck size={20} /></div><div>
          <h2>Eligible whole lots</h2><p>{lotIds.length} selected · up to {MAX_LOTS} lots</p>
        </div></div>
        <fieldset disabled={calculating} className="scope">
          <legend className="sr-only">Lots in proposal scope</legend>
          {scope.map(lot => <label key={lot.id}><input type="checkbox" checked={!excluded.includes(lot.id)}
            onChange={event => setExcluded(old => event.target.checked ? old.filter(id => id !== lot.id) : [...old, lot.id])} />
            <span>{nameOf(board, lot.farmer_id)}</span><strong><Qty grams={lot.terms.grams} /></strong>
          </label>)}
          {!scope.length && <p>Confirm available stock in Produce lots.</p>}
        </fieldset>
        <button className="button primary" onClick={() => void calculate()} disabled={!couldCalculate || calculating || busy}>
          <Calculator size={17} /> {calculating ? "Calculating…" : "Calculate proposal"}
        </button>
        {error && <p className="error-inline" role="alert">{error}</p>}
      </section>
    </div>
    {result && <section className="panel analysis-panel" aria-label="Calculation result">
      <div className="panel-header spread"><div><h2>{feasible ? "Feasible proposal" : "No feasible proposal in this scope"}</h2>
        <p>{result.searched} whole-lot combinations checked</p></div>
        <span className={`pill ${feasible ? "good" : "caution"}`}>{feasible ? "Feasible" : "Action needed"}</span>
      </div>
      <div className="calculation-facts">
        <div><span>Reported stock</span><strong><Qty grams={result.reportedGrams} /></strong></div>
        <div><span>Candidate-compatible</span><strong><Qty grams={result.compatibleGrams} /></strong></div>
        <div><span>{feasible ? "Estimated net" : "Diagnostic net"}</span>
          <strong>{candidate ? rupees(candidate.netPaise) : "—"}</strong>
          {candidate && <small>{rupees(netRatePaise(candidate.netPaise, candidate.grams))}/kg</small>}
        </div>
      </div>
      {result.blockers.length > 0 && <ul className="blockers">{result.blockers.map((blocker, index) =>
        <li key={index}>{displayBlocker(blocker, board)}</li>)}</ul>}
      {result.repairRate && <p className="repair">For this composition, compare a buyer offer of <strong>{rateLabel(result.repairRate)}</strong> or higher.</p>}
      {candidate && <Allocations allocations={candidate.allocations} board={board} />}
      {result.alternatives.length > 0 && <details className="entry-form"><summary>Other feasible compositions</summary>
        <div className="actions">{result.alternatives.map(alternative => <button key={alternative.allocations.map(row => row.lotId).join(",")}
          className="button secondary" disabled={calculating} onClick={() => void calculate(alternative.allocations.map(row => row.lotId))}>
          <Qty grams={alternative.grams} /> · {rupees(alternative.netPaise)}
        </button>)}</div>
      </details>}
      {feasible && shown && <button className="button primary" disabled={busy} onClick={async () => {
        const done = await send({ type: "publish", selection: shown.selection, fingerprint: shown.preview.fingerprint });
        if (done) onPublished();
      }}>Publish for acceptance <ArrowRight size={17} /></button>}
    </section>}
  </div>;
}

export function AgreementPanel({ board, agreement, send, busy, onRevise }: {
  board: Board; agreement: AgreementView; send: Send; busy: boolean; onRevise: () => void;
}) {
  const { ready, candidate, offer, version } = agreement;
  const context = { agreementId: agreement.id, version };
  const isStaff = board.actor.role === "coordinator";
  const canAccept = agreement.state === "open" && (board.actor.role === "farmer" || board.actor.role === "buyer");
  const didAccept = ready.acceptedIds.includes(board.actor.id);
  const positive = ready.status === "ready" || ready.status === "closed";
  return <section className="panel agreement">
    <div className="panel-header spread"><div className="group"><div className="icon-box"><ClipboardCheck size={20} /></div>
      <div><h2>{offer.name}</h2><p>Proposal version {version} · {offer.quality}</p></div></div>
      <span className={`pill ${positive ? "good" : ready.status === "invalid" ? "caution" : ""}`}>{stageNames[ready.status]}</span>
    </div>
    <div className="calculation-facts">
      <div><span>Proposed shipment</span><strong><Qty grams={candidate.grams} /></strong></div>
      <div><span>Accepted quantity</span><strong><Qty grams={ready.acceptedGrams} /></strong></div>
      <div><span>Estimated group net</span><strong>{rupees(candidate.netPaise)}</strong></div>
    </div>
    <dl className="term-list">
      <div><dt>Pickup (IST)</dt><dd>{dateTime(offer.pickupAt)} · {offer.hub}</dd></div>
      <div><dt>Payment</dt><dd>Within {offer.payment.hours} h of {offer.payment.trigger}</dd></div>
      <div><dt>Offer expiry (IST)</dt><dd>{dateTime(offer.expiresAt)}</dd></div>
      <div><dt>Carrier</dt><dd>{agreement.carrier}</dd></div>
      {ready.booking && !ready.booking.cancelled_at && <div><dt>Confirmed booking</dt><dd>{ready.booking.reference}</dd></div>}
    </dl>
    <Allocations allocations={candidate.allocations} board={board} />
    {isStaff && agreement.state === "open" && <div className="approval-list" aria-label="Approvals">
      {[...new Set([...candidate.allocations.map(row => row.farmerId), offer.buyerId])].map(id =>
        <span className={`pill ${ready.acceptedIds.includes(id) ? "good" : ""}`} key={id}>
          {ready.acceptedIds.includes(id) && <CircleCheck size={13} />} {nameOf(board, id)}
        </span>)}
    </div>}
    {canAccept && <div className="actions">
      {didAccept ? <span className="pill good"><CircleCheck size={14} /> Acceptance recorded</span>
        : <button className="button primary" disabled={busy} onClick={() => void send({ type: "accept", ...context })}>Accept these terms</button>}
      {!didAccept && <button className="button secondary" disabled={busy} onClick={() => void send({ type: "decline", ...context })}>Decline</button>}
    </div>}
    {isStaff && ["open", "invalid"].includes(agreement.state) && <div className="actions">
      <button className="button secondary" disabled={busy} onClick={onRevise}>Preview revised terms</button>
      {ready.status === "ready" && <button className="button secondary" disabled={busy}
        onClick={() => void send({ type: "cancelBooking", ...context })}>Cancel carrier booking</button>}
    </div>}
    {isStaff && ready.status === "awaiting-booking" && <form className="inline-form" onSubmit={event => {
      event.preventDefault();
      const reference = String(new FormData(event.currentTarget).get("reference"));
      void send({ type: "book", reference, ...context });
    }}>
      <label className="field"><span>Carrier booking reference</span><input name="reference" required maxLength={250} placeholder="Booking ID or confirmation reference" /></label>
      <button className="button primary" disabled={busy}><Truck size={17} /> Confirm carrier booking</button>
    </form>}
    {agreement.history.length > 1 && <details className="entry-form"><summary>Revision history</summary>
      <ul>{agreement.history.map(item => <li key={item.version}>Version {item.version} · {kg(item.grams)} kg · ₹{item.price}/{offer.rate.unit}</li>)}</ul>
    </details>}
  </section>;
}
