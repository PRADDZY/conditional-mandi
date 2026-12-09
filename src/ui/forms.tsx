"use client";

import { T } from "./language";

import type { FormEvent, ReactNode } from "react";
import { useRef, useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import type { Board } from "../server/board";
import type { LotTerms } from "../domain/terms";
import type { Send } from "./client";
import { GeminiDraft } from "./ai";
import { fromIst, istInput } from "./format";
import { useLanguage } from "./language";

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
  const formRef = useRef<HTMLFormElement>(null);
  const source = lot?.terms;
  const next = new Date(+new Date(board.now) + 86_400_000).toISOString();
  const defaults = source ?? board.lots.find(item => item.state === "active")?.terms;
  const [open, setOpen] = useState(false);
  return <details className="entry-form" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><Plus size={16} />{t(lot ? "Correct lot terms" : "Record a lot")}</summary>
    <form ref={formRef} onSubmit={async event => {
      const form = values(event);
      const terms: LotTerms = {
        grams: form.grams("kg"), variety: form.value("variety"), quality: form.value("quality"), hub: form.value("hub"),
        minimum: form.rate("minimum"), from: form.date("from"), until: form.date("until"),
        payment: form.payment, statement: form.value("statement"), negotiable: form.checked("negotiable"),
      };
      const saved = await send(lot ? { type: "correctLot", lotId: lot.id, version: lot.version, terms }
        : { type: "draftLot", farmerId: board.actor.role === "farmer" ? board.actor.id : form.value("farmer"), terms });
      if (saved) setOpen(false);
    }}>
      <label className="field"><span><T>Farmer’s original statement</T></span>
        <textarea name="statement" rows={2} maxLength={2000} defaultValue={source?.statement}
          placeholder="I have 100 kg of red onion and need ₹24/kg after freight." />
      </label>
      <GeminiDraft form={formRef} locale={locale} />
      <div className="form-grid">
        {!lot && board.actor.role === "coordinator" && label(t("Farmer"), <select name="farmer" required>
          {board.people.filter(actor => actor.role === "farmer").map(actor => <option key={actor.id} value={actor.id}>{actor.name}</option>)}
        </select>)}
        {label(t("Firm quantity (kg)"), number("kg", source && source.grams / 1000, "0.001", "0.001"))}
        {label(t("Variety"), text("variety", defaults?.variety))}
        {label(t("Quality specification"), text("quality", defaults?.quality))}
        {label(t("Collection hub"), text("hub", defaults?.hub))}
        {label(t("Minimum net rate (₹)"), number("minimum", source?.minimum.rupees, "0.0001"))}
        {label(t("Minimum rate unit"), <select name="minimumUnit" defaultValue={source?.minimum.unit}>{rateUnits}</select>)}
        {label(t("Pickup from (IST)"), time("from", defaults?.from ?? next))}
        {label(t("Pickup until (IST)"), time("until", defaults?.until ?? next))}
        {label(t("Payment trigger"), <select name="trigger" defaultValue={defaults?.payment.trigger}>{paymentTriggers}</select>)}
        {label(t("Payment within (hours)"), number("hours", defaults?.payment.hours ?? 8))}
      </div>
      <label className="check-field"><input type="checkbox" name="negotiable" defaultChecked={source?.negotiable} />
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
