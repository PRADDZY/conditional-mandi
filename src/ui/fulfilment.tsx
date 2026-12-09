"use client";

import { T } from "./language";

import { Banknote, ClipboardCheck, PackageCheck } from "lucide-react";
import type { AgreementView, Board } from "../server/board";
import type { Send } from "./client";
import { dateTime, kg, rupees } from "./format";
import { useLanguage } from "./language";
import { Qty } from "./shipment";

const paymentStatus = {
  "awaiting-delivery": "Awaiting recorded delivery",
  "awaiting-goods-acceptance": "Awaiting acceptance of delivered goods",
  "due": "Receipt pending",
  "receipt-overdue": "Receipt overdue",
  "received": "Received in full",
  "nothing-due": "No payment due",
} as const;

export function FulfilmentPanel({ board, agreement, busy, send }: { board: Board; agreement: AgreementView; busy: boolean; send: Send }) {
  const { t, locale } = useLanguage();
  const context = { agreementId: agreement.id, version: agreement.version };
  const staff = board.actor.role === "coordinator";
  const buyer = board.actor.role === "buyer" && board.actor.id === agreement.offer.buyerId;
  const reviewer = board.actor.role === "reviewer";
  const delivery = agreement.fulfilment.find(event => event.type === "delivery");
  const handover = agreement.fulfilment.find(event => event.type === "handover");
  const name = (id: string) => board.people.find(person => person.id === id)?.name ?? "Member";
  if (agreement.ready.status !== "ready" && !["in_transit", "settling", "closed"].includes(agreement.state)) return null;

  const peopleToPay = agreement.settlement.filter(leg => staff ? leg.kind === "fpo-to-farmer" : buyer && leg.kind === "buyer-to-fpo");
  const currency = (paise: number | null) => paise === null ? t("Pending inspection") : rupees(paise, `${locale}-IN`);
  const ready = agreement.ready.status === "ready";
  return <section className="panel fulfilment">
    <div className="panel-header">
      <div className="icon-box">{delivery ? <Banknote size={20} /> : <PackageCheck size={20} />}</div>
      <div><h2>{t(delivery ? "Delivery and settlement" : "Handover and delivery")}</h2>
        <p><T>Record what the carrier collected, what the buyer accepted, and what each party received.</T></p></div>
    </div>
    {ready && staff && <form className="inline-form" onSubmit={event => {
      event.preventDefault();
      void send({ type: "handover", ...context, reference: String(new FormData(event.currentTarget).get("reference")) });
    }}>
      <p className="handover-note">{t("Record the agreed weight of {weight} kg. Correct the lot and approve revised terms if the weigh-in differs.", { weight: kg(agreement.candidate.grams) })}</p>
      <label className="field"><span><T>Handover evidence reference</T></span><input name="reference" required maxLength={250} placeholder="Weigh slip or handover ID" /></label>
      <button className="button primary" disabled={busy}><T>Record handover</T></button>
    </form>}
    {handover && <dl className="term-list"><div><dt><T>Handed over</T></dt><dd><Qty grams={agreement.candidate.grams} /></dd></div>
      <div><dt><T>Custody reference</T></dt><dd>{handover.data.reference}</dd></div></dl>}
    {buyer && agreement.state === "in_transit" && <form className="delivery-form" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      void send({ type: "deliver", ...context, reference: String(data.get("reference")),
        accepted: agreement.deliveryLots.map(lot => ({ lotId: lot.id, grams: Math.round(Number(data.get(lot.id)) * 1000) })) });
    }}>
      <div className="form-grid">
        {agreement.deliveryLots.map((lot, index) => <label className="field" key={lot.id}>
          <span>{t("Lot {index} accepted (kg)", { index: index + 1 })}</span>
          <input name={lot.id} type="number" min={0} max={lot.grams / 1000} step="0.001" defaultValue={lot.grams / 1000} required />
        </label>)}
      </div>
      <div className="inline-form"><label className="field"><span><T>Delivery evidence reference</T></span>
        <input name="reference" required maxLength={250} placeholder="Delivery inspection ID" /></label>
        <button className="button primary" disabled={busy}><T>Record delivery</T></button></div>
    </form>}
    {delivery && <div className="settlement">
      <dl className="term-list">{(staff || buyer || reviewer) && <div><dt><T>Accepted delivery invoice</T></dt><dd>{rupees(delivery.data.invoicePaise)}</dd></div>}
        <div><dt><T>Delivery evidence</T></dt><dd>{delivery.data.reference}</dd></div>
      </dl>
      {!!delivery.data.lines?.length && <div className="table-scroll" tabIndex={0} role="region" aria-label={t("Settlement breakdown")}><table><thead><tr>
        <th scope="col"><T>Farmer</T></th><th scope="col"><T>Accepted</T></th><th scope="col"><T>Rejected</T></th><th scope="col"><T>Agreed charges</T></th><th scope="col"><T>Actual net due</T></th>
      </tr></thead><tbody>{delivery.data.lines.map(line => <tr key={line.lotId}><th scope="row">{name(line.farmerId)}</th>
        <td><Qty grams={line.grams} /></td><td><Qty grams={line.rejectedGrams} /></td>
        <td>{rupees(line.chargePaise)}</td><td className="sum">{rupees(line.duePaise)}</td></tr>)}</tbody></table></div>}
    </div>}
    <div className="settlement">
      <h3><T>Payment balances</T></h3>
      {agreement.settlement.map(leg => <details className="entry-form" key={leg.kind === "buyer-to-fpo" ? leg.kind : leg.payeeId} open>
        <summary>{leg.kind === "buyer-to-fpo" ? t("Buyer to FPO") : t("FPO to {name}", { name: name(leg.payeeId!) })} · {t(paymentStatus[leg.status])}</summary>
        <dl className="term-list">
          <div><dt><T>Payment deadline</T></dt><dd>{leg.dueAt ? `${dateTime(leg.dueAt, `${locale}-IN`)} IST` : t("Deadline has not started")}</dd></div>
          <div><dt><T>Amount due</T></dt><dd>{currency(leg.amountDuePaise)}</dd></div>
          <div><dt><T>Reported amount</T></dt><dd>{currency(leg.reportedPaise)}</dd></div>
          <div><dt><T>Confirmed received</T></dt><dd>{currency(leg.receivedPaise)}</dd></div>
          <div><dt><T>Still unreported</T></dt><dd>{currency(leg.unreportedPaise)}</dd></div>
          <div><dt><T>Still unreceived</T></dt><dd>{currency(leg.unreceivedPaise)}</dd></div>
        </dl>
      </details>)}
      {agreement.payments.length > 0 && <ul className="payment-list">{agreement.payments.map(payment =>
        <li key={payment.id}><div><strong>{name(payment.payer_id)} → {name(payment.payee_id)}</strong>
          <small>{payment.reference}</small></div><strong>{rupees(Number(payment.paise))}</strong>
          <span className={`pill ${payment.received_at ? "good" : ""}`}>{t(payment.received_at ? "Receipt confirmed" : "Payment reported")}</span>
          {!payment.received_at && agreement.state === "settling" && payment.payee_id === board.actor.id
            && <button className="button secondary" disabled={busy} onClick={() => void send({ type: "confirmReceipt", ...context, paymentId: payment.id })}>
              <ClipboardCheck size={16} /> <T>Confirm receipt</T></button>}
        </li>)}</ul>}
      {agreement.state === "settling" && peopleToPay.map(({ payeeId, unreportedPaise: owing }) => {
        return payeeId && owing !== null && owing > 0 && <details className="entry-form" key={payeeId}>
          <summary>{buyer ? t("Report buyer payment") : t("Report payment for {name}", { name: name(payeeId) })} · {t("{amount} unreported", { amount: currency(owing) })}</summary>
          <form onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void send({ type: "reportPayment", ...context, payeeId,
              paise: Math.round(Number(data.get("amount")) * 100), reference: String(data.get("reference")) });
          }}>
            <div className="form-grid">
              <label className="field"><span><T>Payment amount (₹)</T></span>
                <input name="amount" type="number" min="0.01" step="0.01" max={owing / 100} defaultValue={owing / 100} required /></label>
              <label className="field"><span><T>Payment reference</T></span><input name="reference" maxLength={250} required /></label>
            </div>
            <button className="button primary" disabled={busy}><T>Report payment</T></button>
          </form>
        </details>;
      })}
    </div>
    {agreement.issues.map(issue => <div key={issue.id} className="issue">
      <div className="spread"><strong>{issue.description}</strong><span className={`pill ${issue.resolved_at ? "good" : "caution"}`}>
        {t(issue.resolved_at ? "Resolved" : "Issue open")}</span></div>
      {issue.resolution && <p>{issue.resolution}</p>}
      {reviewer && !issue.resolved_at && <form className="inline-form" onSubmit={event => {
        event.preventDefault();
        void send({ type: "resolveIssue", ...context, issueId: issue.id,
          resolution: String(new FormData(event.currentTarget).get("resolution")) });
      }}>
        <label className="field"><span><T>Resolution and custody decision</T></span><input name="resolution" required maxLength={1000} /></label>
        <button className="button secondary" disabled={busy}><T>Resolve issue</T></button>
      </form>}
    </div>)}
    {["in_transit", "settling"].includes(agreement.state) && <details className="entry-form">
      <summary><T>Raise a fulfilment or payment issue</T></summary>
      <form onSubmit={event => {
        event.preventDefault();
        void send({ type: "raiseIssue", ...context, description: String(new FormData(event.currentTarget).get("description")) });
      }}>
        <label className="field"><span><T>Issue details and evidence</T></span><textarea name="description" required maxLength={1000} /></label>
        <button className="button secondary" disabled={busy}><T>Record issue</T></button>
      </form>
    </details>}
  </section>;
}
