"use client";

import { Banknote, ClipboardCheck, PackageCheck } from "lucide-react";
import type { AgreementView, Board } from "../server/board";
import type { Send } from "./client";
import { kg, rupees } from "./format";
import { Qty } from "./shipment";

export function FulfilmentPanel({ board, agreement, busy, send }: { board: Board; agreement: AgreementView; busy: boolean; send: Send }) {
  const context = { agreementId: agreement.id, version: agreement.version };
  const staff = board.actor.role === "coordinator";
  const buyer = board.actor.role === "buyer" && board.actor.id === agreement.offer.buyerId;
  const reviewer = board.actor.role === "reviewer";
  const delivery = agreement.fulfilment.find(event => event.type === "delivery");
  const handover = agreement.fulfilment.find(event => event.type === "handover");
  const name = (id: string) => board.people.find(person => person.id === id)?.name ?? "Member";
  if (agreement.ready.status !== "ready" && !["in_transit", "settling", "closed"].includes(agreement.state)) return null;

  const due = new Map<string, number>();
  for (const line of delivery?.data.lines ?? []) due.set(line.farmerId, (due.get(line.farmerId) ?? 0) + line.duePaise);
  const coordinator = board.people.find(person => person.role === "coordinator");
  const peopleToPay = staff ? [...due.keys()] : coordinator && buyer ? [coordinator.id] : [];
  const ready = agreement.ready.status === "ready";
  return <section className="panel fulfilment">
    <div className="panel-header">
      <div className="icon-box">{delivery ? <Banknote size={20} /> : <PackageCheck size={20} />}</div>
      <div><h2>{delivery ? "Delivery and settlement" : "Handover and delivery"}</h2>
        <p>Record what the carrier collected, what the buyer accepted, and what each party received.</p></div>
    </div>
    {ready && staff && <form className="inline-form" onSubmit={event => {
      event.preventDefault();
      void send({ type: "handover", ...context, reference: String(new FormData(event.currentTarget).get("reference")) });
    }}>
      <p className="handover-note">Record the agreed weight of <strong><Qty grams={agreement.candidate.grams} /></strong>. Correct the lot and approve revised terms if the weigh-in differs.</p>
      <label className="field"><span>Handover evidence reference</span><input name="reference" required maxLength={250} placeholder="Weigh slip or handover ID" /></label>
      <button className="button primary" disabled={busy}>Record handover</button>
    </form>}
    {handover && <dl className="term-list"><div><dt>Handed over</dt><dd><Qty grams={agreement.candidate.grams} /></dd></div>
      <div><dt>Custody reference</dt><dd>{handover.data.reference}</dd></div></dl>}
    {buyer && agreement.state === "in_transit" && <form className="delivery-form" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      void send({ type: "deliver", ...context, reference: String(data.get("reference")),
        accepted: agreement.deliveryLots.map(lot => ({ lotId: lot.id, grams: Math.round(Number(data.get(lot.id)) * 1000) })) });
    }}>
      <div className="form-grid">
        {agreement.deliveryLots.map((lot, index) => <label className="field" key={lot.id}>
          <span>Lot {index + 1} accepted (kg)</span>
          <input name={lot.id} type="number" min={0} max={lot.grams / 1000} step="0.001" defaultValue={lot.grams / 1000} required />
        </label>)}
      </div>
      <div className="inline-form"><label className="field"><span>Delivery evidence reference</span>
        <input name="reference" required maxLength={250} placeholder="Delivery inspection ID" /></label>
        <button className="button primary" disabled={busy}>Record delivery</button></div>
    </form>}
    {delivery && <div className="settlement">
      <dl className="term-list"><div><dt>Accepted delivery invoice</dt><dd>{rupees(delivery.data.invoicePaise ?? 0)}</dd></div>
        <div><dt>Delivery evidence</dt><dd>{delivery.data.reference}</dd></div>
        {staff && <div><dt>Net due to farmers</dt><dd>{rupees([...due.values()].reduce((sum, paise) => sum + paise, 0))}</dd></div>}
      </dl>
      {!!delivery.data.lines?.length && <div className="table-scroll"><table><thead><tr>
        <th scope="col">Farmer</th><th scope="col">Accepted</th><th scope="col">Rejected</th><th scope="col">Agreed charges</th><th scope="col">Actual net due</th>
      </tr></thead><tbody>{delivery.data.lines.map(line => <tr key={line.lotId}><th scope="row">{name(line.farmerId)}</th>
        <td><Qty grams={line.grams} /></td><td><Qty grams={line.rejectedGrams} /></td>
        <td>{rupees(line.chargePaise)}</td><td className="sum">{rupees(line.duePaise)}</td></tr>)}</tbody></table></div>}
      {agreement.payments.length > 0 && <ul className="payment-list">{agreement.payments.map(payment =>
        <li key={payment.id}><div><strong>{name(payment.payer_id)} → {name(payment.payee_id)}</strong>
          <small>{payment.reference}</small></div><strong>{rupees(Number(payment.paise))}</strong>
          <span className={`pill ${payment.received_at ? "good" : ""}`}>{payment.received_at ? "Receipt confirmed" : "Payment reported"}</span>
          {!payment.received_at && agreement.state === "settling" && payment.payee_id === board.actor.id
            && <button className="button secondary" disabled={busy} onClick={() => void send({ type: "confirmReceipt", ...context, paymentId: payment.id })}>
              <ClipboardCheck size={16} /> Confirm receipt</button>}
        </li>)}</ul>}
      {agreement.state === "settling" && peopleToPay.map(payeeId => {
        const paid = agreement.payments.filter(row => buyer ? row.payer_id === board.actor.id : row.payee_id === payeeId)
          .reduce((total, row) => total + Number(row.paise), 0);
        const owing = (buyer ? delivery.data.invoicePaise ?? 0 : due.get(payeeId) ?? 0) - paid;
        return owing > 0 && <details className="entry-form" key={payeeId}>
          <summary>{buyer ? "Report buyer payment" : `Report payment for ${name(payeeId)}`} · {rupees(owing)} outstanding</summary>
          <form onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void send({ type: "reportPayment", ...context, payeeId,
              paise: Math.round(Number(data.get("amount")) * 100), reference: String(data.get("reference")) });
          }}>
            <div className="form-grid">
              <label className="field"><span>Payment amount (₹)</span>
                <input name="amount" type="number" min="0.01" step="0.01" max={owing / 100} defaultValue={owing / 100} required /></label>
              <label className="field"><span>Payment reference</span><input name="reference" maxLength={250} required /></label>
            </div>
            <button className="button primary" disabled={busy}>Report payment</button>
          </form>
        </details>;
      })}
    </div>}
    {agreement.issues.map(issue => <div key={issue.id} className="issue">
      <div className="spread"><strong>{issue.description}</strong><span className={`pill ${issue.resolved_at ? "good" : "caution"}`}>
        {issue.resolved_at ? "Resolved" : "Issue open"}</span></div>
      {issue.resolution && <p>{issue.resolution}</p>}
      {reviewer && !issue.resolved_at && <form className="inline-form" onSubmit={event => {
        event.preventDefault();
        void send({ type: "resolveIssue", ...context, issueId: issue.id,
          resolution: String(new FormData(event.currentTarget).get("resolution")) });
      }}>
        <label className="field"><span>Resolution and custody decision</span><input name="resolution" required maxLength={1000} /></label>
        <button className="button secondary" disabled={busy}>Resolve issue</button>
      </form>}
    </div>)}
    {["in_transit", "settling"].includes(agreement.state) && <details className="entry-form">
      <summary>Raise a fulfilment or payment issue</summary>
      <form onSubmit={event => {
        event.preventDefault();
        void send({ type: "raiseIssue", ...context, description: String(new FormData(event.currentTarget).get("description")) });
      }}>
        <label className="field"><span>Issue details and evidence</span><textarea name="description" required maxLength={1000} /></label>
        <button className="button secondary" disabled={busy}>Record issue</button>
      </form>
    </details>}
  </section>;
}
