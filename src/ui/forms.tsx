"use client";

import { T } from "./language";

import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import type { Board } from "../server/board";
import type { LotTerms } from "../domain/terms";
import type { Send } from "./client";
import { GeminiDraft } from "./ai";
import { fromIst, istInput } from "./format";
import { useLanguage } from "./language";
import { applySuggestions, completeLotDraft, copySharedTerms, lotDraft, updateLotDraft } from "./lot-draft";
import type { LotField } from "./lot-draft";

const paymentTriggers = <><option value="delivery"><T>Delivery</T></option><option value="acceptance"><T>Acceptance</T></option></>;
const label = (title: string, field: ReactNode) => <label className="field"><span>{title}</span>{field}</label>;
const text = (name: string, value?: string) => <input name={name} required maxLength={120} defaultValue={value} />;
const number = (name: string, value?: number | string, step = "1", min = "0") =>
  <input name={name} type="number" required min={min} step={step} defaultValue={value} />;
const time = (name: string, value: string) => <input name={name} type="datetime-local" required defaultValue={istInput(value)} />;
const rateUnits = <><option value="kg">kg</option><option value="quintal">quintal</option></>;

function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const value = (name: string) => String(data.get(name) ?? "").trim();
  return {
    value,
    grams: (name: string) => Math.round(Number(value(name)) * 1000),
    date: (name: string) => fromIst(value(name)),
    payment: { trigger: value("trigger") as LotTerms["payment"]["trigger"], hours: Number(value("hours")) },
    rate: (name: string) => ({ rupees: value(name), unit: value(name + "Unit") as "kg" | "quintal" }),
    checked: (name: string) => data.has(name),
  };
}

export function LotForm({ board, send, busy, lot }: { board: Board; send: Send; busy: boolean; lot?: Board["lots"][number] }) {
  const { locale, t } = useLanguage();
  const id = useId();
  const errorRef = useRef<HTMLParagraphElement>(null);
  const shared = !lot ? board.lots.find(item => item.state === "active") : undefined;
  const sharedSource = shared && (board.people.find(person => person.id === shared.farmer_id)?.name ?? "Confirmed lot");
  const [draft, setDraft] = useState(() => lotDraft(lot?.terms));
  const [statement, setStatement] = useState(lot?.terms.statement ?? "");
  const [farmer, setFarmer] = useState(board.actor.role === "farmer" ? board.actor.id :
    board.people.find(actor => actor.role === "farmer")?.id ?? "");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<{ message: string; field?: LotField }>();
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  const setField = (name: LotField, value: string) => {
    setDraft(previous => updateLotDraft(previous, { [name]: { value, provenance: { kind: "entered" } } }));
    setError(undefined);
  };
  const field = (title: string, name: LotField, type = "text", options?: ReactNode) => {
    const term = draft[name];
    const sourceId = term.value && term.provenance ? `${id}-${name}-source` : undefined;
    const input = { name, value: term.value, required: true, "aria-invalid": error?.field === name || undefined,
      "aria-describedby": sourceId,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setField(name, event.target.value) };
    return <div><label className="field"><span>{t(title)}</span>
        {options ? <select {...input}><option value="">{t("Choose a value")}</option>{options}</select>
          : <input {...input} type={type} step={type === "number" ? "any" : undefined} maxLength={120} />}
      </label>
      {sourceId && term.provenance && <small id={sourceId} className="field-provenance">{
        term.provenance.kind === "copied" ? t("Copied from {source}", { source: term.provenance.source ?? "" })
          : term.provenance.kind === "statement" ? t("Statement: {source}", { source: term.provenance.source ?? "" })
            : t(term.provenance.kind === "existing" ? "Current lot" : "Entered manually")
      }</small>}
    </div>;
  };
  return <details className="entry-form" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><Plus size={16} />{t(lot ? "Correct lot terms" : "Record a lot")}</summary>
    <form noValidate onSubmit={async event => {
      event.preventDefault();
      const result = completeLotDraft(draft, statement);
      if (!result.terms || (!lot && !farmer)) {
        const message = result.missing ? t("Resolve these conditions: {fields}", { fields: result.missing.map(name => t(name)).join(", ") })
          : result.error ? t(result.error, { field: result.label ? t(result.label) : "" }) : t("Choose a farmer.");
        setError({ message, field: result.field });
        return;
      }
      const saved = await send(lot ? { type: "correctLot", lotId: lot.id, version: lot.version, terms: result.terms }
        : { type: "draftLot", farmerId: farmer, terms: result.terms });
      if (saved) {
        setOpen(false);
        if (!lot) { setDraft(lotDraft()); setStatement(""); }
      }
    }}>
      {error && <p className="error-inline" ref={errorRef} role="alert" tabIndex={-1}>{error.message}</p>}
      <label className="field"><span><T>Farmer’s original statement</T></span>
        <textarea name="statement" rows={2} maxLength={2000} value={statement} onChange={event => setStatement(event.target.value)}
          placeholder="I have 100 kg of red onion and need ₹24/kg after freight." />
      </label>
      <GeminiDraft statement={statement} stamp={JSON.stringify({ statement, farmer, draft })} locale={locale}
        onApply={result => { setDraft(previous => applySuggestions(previous, result)); setError(undefined); }} />
      {shared && sharedSource && <button type="button" className="button secondary" onClick={() => {
        setDraft(previous => copySharedTerms(previous, shared.terms, sharedSource));
        setError(undefined);
      }}>{t("Copy shared terms from {source}", { source: sharedSource })}</button>}
      <div className="form-grid">
        {!lot && board.actor.role === "coordinator" && label(t("Farmer"), <select name="farmer" required value={farmer}
          onChange={event => setFarmer(event.target.value)}>
          {board.people.filter(actor => actor.role === "farmer").map(actor => <option key={actor.id} value={actor.id}>{actor.name}</option>)}
        </select>)}
        {field("Firm quantity (kg)", "kg", "number")}
        {field("Variety", "variety")}
        {field("Quality specification", "quality")}
        {field("Collection hub", "hub")}
        {field("Minimum rate (₹)", "minimum", "number")}
        {field("Rate basis", "basis", "", <><option value="net">{t("Net after costs")}</option><option value="gross">{t("Gross before costs")}</option></>)}
        {field("Minimum rate unit", "minimumUnit", "", rateUnits)}
        {field("Pickup from (IST)", "from", "datetime-local")}
        {field("Pickup until (IST)", "until", "datetime-local")}
        {field("Payment trigger", "trigger", "", paymentTriggers)}
        {field("Payment within (hours)", "hours", "number")}
      </div>
      <label className="check-field"><input type="checkbox" name="negotiable" checked={draft.negotiable.value === "yes"}
        onChange={event => setField("negotiable", event.target.checked ? "yes" : "no")} />
        {t("The farmer is open to discussing changes.")}</label>
      <button className="button primary" disabled={busy}><T>Save for farmer review</T> <ArrowRight size={16} /></button>
    </form>
  </details>;
}

export function OfferForm({ board, busy, send }: { board: Board; busy: boolean; send: Send }) {
  const { t } = useLanguage();
  const base = board.offers[0]?.terms;
  const next = new Date(+new Date(board.now) + 86_400_000).toISOString();
  return <details className="entry-form">
    <summary><Plus size={16} /><T>Record a buyer offer</T></summary>
    <form onSubmit={event => {
      const form = values(event);
      void send({ type: "addOffer", buyerId: board.actor.role === "buyer" ? board.actor.id : form.value("buyer"), terms: {
        name: form.value("name"), rate: form.rate("rate"), minGrams: form.grams("min"), maxGrams: form.grams("max"),
        variety: form.value("variety"), quality: form.value("quality"), hub: form.value("hub"),
        pickupAt: form.date("pickup"), payment: form.payment, expiresAt: form.date("expiry"),
      } });
    }}>
      <div className="form-grid">
        {board.actor.role === "coordinator" && label(t("Buyer"), <select name="buyer" required>
          {board.people.filter(actor => actor.role === "buyer").map(actor => <option key={actor.id} value={actor.id}>{actor.name}</option>)}
        </select>)}
        {label(t("Offer name"), text("name"))}
        {label(t("Gross rate (₹)"), number("rate", undefined, "0.0001"))}
        {label(t("Offer unit"), <select name="rateUnit">{rateUnits}</select>)}
        {label(t("Minimum (kg)"), number("min", base && base.minGrams / 1000, "0.001", "0.001"))}
        {label(t("Maximum (kg)"), number("max", base && base.maxGrams / 1000, "0.001", "0.001"))}
        {label(t("Variety"), text("variety", base?.variety))}
        {label(t("Quality specification"), text("quality", base?.quality))}
        {label(t("Collection hub"), text("hub", base?.hub))}
        {label(t("Pickup time (IST)"), time("pickup", base?.pickupAt ?? next))}
        {label(t("Offer expires (IST)"), time("expiry", base?.expiresAt ?? next))}
        {label(t("Payment trigger"), <select name="trigger" defaultValue={base?.payment.trigger}>{paymentTriggers}</select>)}
        {label(t("Payment within (hours)"), number("hours", base?.payment.hours ?? 8))}
      </div>
      <button className="button primary" disabled={busy}><T>Save buyer offer</T> <ArrowRight size={16} /></button>
    </form>
  </details>;
}

export function QuoteForm({ board, busy, send }: { board: Board; busy: boolean; send: Send }) {
  const { t } = useLanguage();
  const base = board.quotes[0]?.terms;
  const next = new Date(+new Date(board.now) + 86_400_000).toISOString();
  return <details className="entry-form">
    <summary><Plus size={16} /><T>Record a freight quote</T></summary>
    <form onSubmit={event => {
      const form = values(event);
      void send({ type: "addQuote", terms: {
        carrier: form.value("carrier"), fixedPaise: Math.round(Number(form.value("fixed")) * 100),
        handling: form.rate("handling"), capacityGrams: form.grams("capacity"), hub: form.value("hub"),
        from: form.date("from"), until: form.date("until"), expiresAt: form.date("expiry"),
      } });
    }}>
      <div className="form-grid">
        {label(t("Carrier"), text("carrier"))}
        {label(t("Fixed freight (₹)"), number("fixed", undefined, "0.01"))}
        {label(t("Handling rate (₹)"), number("handling", undefined, "0.0001"))}
        {label(t("Handling unit"), <select name="handlingUnit">{rateUnits}</select>)}
        {label(t("Capacity (kg)"), number("capacity", base && base.capacityGrams / 1000, "0.001", "0.001"))}
        {label(t("Collection hub"), text("hub", base?.hub))}
        {label(t("Pickup from (IST)"), time("from", base?.from ?? next))}
        {label(t("Pickup until (IST)"), time("until", base?.until ?? next))}
        {label(t("Quote expires (IST)"), time("expiry", base?.expiresAt ?? next))}
      </div>
      <button className="button primary" disabled={busy}><T>Save freight quote</T> <ArrowRight size={16} /></button>
    </form>
  </details>;
}
