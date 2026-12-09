"use client";

import { T, useLanguage } from "./language";

import { useState } from "react";
import { MapPin, ShieldCheck, Store } from "lucide-react";
import { marketSource, observations } from "../domain/market";
import type { Board } from "../server/board";
import type { Send } from "./client";
import { dateTime, fromIst, istInput, kg, rateLabel, rupees } from "./format";

export function MarketPanel({ board, busy, send }: { board: Board; busy: boolean; send: Send }) {
  const { t } = useLanguage();
  const [location, setLocation] = useState("");
  const [variety, setVariety] = useState("");
  const [grade, setGrade] = useState("");
  const [quantity, setQuantity] = useState("");
  const includes = (value: string, query: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  const rows = observations.filter(row => includes(row.market, location) && includes(row.variety, variety) && !grade.trim());
  const offers = board.offers.filter(({ terms }) => includes(terms.hub, location) && includes(terms.variety, variety)
    && includes(terms.quality, grade) && (!quantity || (+quantity * 1000 >= terms.minGrams && +quantity * 1000 <= terms.maxGrams)));
  return <div className="builder">
    <section className="panel">
      <div className="panel-header"><div className="icon-box"><MapPin size={20} /></div>
        <div><h2><T>Compare market and buyer terms</T></h2><p><T>Filter by location, variety, grade and shipment weight.</T></p></div>
      </div>
      <div className="form-grid">
        <label className="field"><span><T>Location</T></span><input value={location} onChange={event => setLocation(event.target.value)} /></label>
        <label className="field"><span><T>Commodity or variety</T></span><input value={variety} onChange={event => setVariety(event.target.value)} /></label>
        <label className="field"><span><T>Quality specification</T></span><input value={grade} onChange={event => setGrade(event.target.value)} /></label>
        <label className="field"><span><T>Shipment quantity (kg)</T></span><input type="number" min={1} value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
      </div>
    </section>
    <section className="panel market-panel">
      <div className="panel-header spread"><div className="group"><div className="icon-box"><Store size={20} /></div><div>
        <h2><T>Historical wholesale observations</T></h2><p><T>Red onion · price per quintal · grade unspecified</T></p></div></div>
        <a className="text-button" href={marketSource} target="_blank" rel="noreferrer"><T>MSAMB source</T></a>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={t("Historical wholesale observations")}><table><thead><tr><th scope="col"><T>Market</T></th><th scope="col"><T>Observed</T></th>
        <th scope="col"><T>Minimum</T></th><th scope="col"><T>Maximum</T></th><th scope="col"><T>Typical rate / quintal</T></th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.market}</th><td>{row.observed}</td>
          <td>{rupees(row.minimum * 100)}</td><td>{rupees(row.maximum * 100)}</td><td className="sum">{rupees(row.typical * 100)}</td></tr>)}</tbody>
      </table></div>
      {!rows.length && <p className="empty"><T>No observations match those filters.</T></p>}
      <p className="market-note">Source classification <span lang="mr">लाल</span>. Typical rate is labeled <span lang="mr">सर्वसाधारण दर</span> by MSAMB. Retrieved 9 December 2026.</p>
    </section>
    <section className="panel market-panel">
      <div className="panel-header"><div className="icon-box"><Store size={20} /></div><div>
        <h2><T>Buyer offers</T></h2><p><T>Quoted rates, pickup windows and payment terms.</T></p></div></div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={t("Buyer offers")}><table><thead><tr><th scope="col"><T>Offer</T></th><th scope="col"><T>Gross rate</T></th><th scope="col"><T>Quantity</T></th>
        <th scope="col"><T>Pickup (IST)</T></th><th scope="col"><T>Payment</T></th><th scope="col"><T>Expiry (IST)</T></th></tr></thead><tbody>
        {offers.map(({ id, terms }) => <tr key={id}><th scope="row">{terms.name}</th><td>{rateLabel(terms.rate)}</td>
          <td>{kg(terms.minGrams)}–{kg(terms.maxGrams)} kg</td><td>{dateTime(terms.pickupAt)}</td>
          <td>{terms.payment.hours} h · {terms.payment.trigger}</td><td>{dateTime(terms.expiresAt)}</td></tr>)}
      </tbody></table></div>
      {!offers.length && <p className="empty"><T>No offers match those filters.</T></p>}
    </section>
    {(board.reviews.length > 0 || board.actor.role === "buyer") && <section className="panel market-panel">
      <div className="panel-header"><div className="icon-box"><ShieldCheck size={20} /></div><div>
        <h2><T>Buyer evidence review</T></h2><p>{t(board.demo ? "Evidence and identities in this workspace are synthetic." : "Evidence, scope and reviewer for each buyer.")}</p></div></div>
      {board.reviews.map(review => <div className="review-card" key={review.buyer_id}>
        <div className="spread"><strong>{board.people.find(person => person.id === review.buyer_id)?.name ?? "Buyer"}</strong>
          <span className={`pill ${review.status === "reviewed" && !review.expired ? "good" : "caution"}`}>
            {t(review.expired ? "Expired" : review.status)}</span></div>
        <dl className="term-list">
          <div><dt><T>Evidence</T></dt><dd>{review.evidence}</dd></div><div><dt><T>Scope</T></dt><dd>{review.scope}</dd></div>
          {review.reviewed_at && <div><dt><T>Reviewed by</T></dt><dd>{board.people.find(person => person.id === review.reviewer_id)?.name ?? "FPO reviewer"} · {dateTime(review.reviewed_at)}</dd></div>}
          <div><dt><T>Validity (IST)</T></dt><dd>{dateTime(review.expires_at)}</dd></div>
        </dl>
        {board.actor.role === "reviewer" && review.status === "submitted" && !review.expired && <div className="actions">
          <button className="button primary" disabled={busy} onClick={() => void send({ type: "reviewBuyer", buyerId: review.buyer_id, decision: "reviewed" })}><T>Mark reviewed</T></button>
          <button className="button secondary" disabled={busy} onClick={() => void send({ type: "reviewBuyer", buyerId: review.buyer_id, decision: "rejected" })}><T>Reject evidence</T></button>
        </div>}
      </div>)}
      {board.actor.role === "buyer" && <details className="entry-form"><summary><T>Submit buyer evidence</T></summary>
        <form onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void send({ type: "submitBuyerEvidence", evidence: String(data.get("evidence")), scope: String(data.get("scope")),
            expiresAt: fromIst(String(data.get("expiresAt"))) });
        }}><div className="form-grid">
          <label className="field"><span><T>Evidence source or reference</T></span><input name="evidence" required maxLength={1000} /></label>
          <label className="field"><span><T>Evidence scope</T></span><input name="scope" required maxLength={120} /></label>
          <label className="field"><span><T>Evidence expires (IST)</T></span><input name="expiresAt" type="datetime-local" required
            defaultValue={istInput(new Date(+new Date(board.now) + 7 * 86_400_000))} /></label>
        </div><button className="button primary" disabled={busy}><T>Submit for review</T></button></form>
      </details>}
    </section>}
  </div>;
}
