"use client";

import { T, useLanguage } from "./language";

import { useRef, useState } from "react";
import type { RefObject } from "react";
import { Sparkles } from "lucide-react";
import { observations } from "../domain/market";
import type { Selection } from "../server/contracts";
import type { Extraction, Locale } from "../server/gemini";
import { rupees } from "./format";

async function aiRequest<T>(body: unknown): Promise<T> {
  const response = await fetch("/api/gemini", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Gemini could not complete this request.");
  return result as T;
}

export function GeminiDraft({ form, locale }: { form: RefObject<HTMLFormElement | null>; locale: Locale }) {
  const { t } = useLanguage();
  const [suggestion, setSuggestion] = useState<{ result: Extraction; stamp: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const current = () => form.current ? JSON.stringify([...new FormData(form.current)]) : "";
  async function extract() {
    if (!form.current) return;
    const statement = String(new FormData(form.current).get("statement") ?? "").trim();
    if (statement.length < 3) { setError("Enter the farmer’s statement first."); return; }
    const stamp = current();
    const version = ++turn.current;
    setError("");
    setSuggestion(undefined);
    setBusy(true);
    try {
      const result = await aiRequest<{ extraction: Extraction }>({ task: "extract", statement, locale });
      if (turn.current !== version) return;
      if (stamp !== current()) { setError("The fields changed. Ask Gemini to read the current draft."); return; }
      setSuggestion({ result: result.extraction, stamp });
    } catch (problem) {
      if (turn.current === version) setError(problem instanceof Error ? problem.message : "Use the manual fields.");
    } finally { if (turn.current === version) setBusy(false); }
  }
  function apply() {
    if (!form.current || !suggestion) return;
    if (suggestion.stamp !== current()) { setSuggestion(undefined); setError("The fields changed. Ask Gemini to read the current draft."); return; }
    const { fields } = suggestion.result;
    const mapping = {
      kg: fields.quantityKg.value, variety: fields.variety.value, quality: fields.quality.value, hub: fields.hub.value,
      minimum: fields.priceBasis.value === "net" && fields.rateUnit.value ? fields.minimumRupees.value : null,
      minimumUnit: fields.priceBasis.value === "net" && fields.minimumRupees.value ? fields.rateUnit.value : null,
      from: fields.pickupFrom.value, until: fields.pickupUntil.value,
      trigger: fields.paymentTrigger.value && fields.paymentHours.value !== null ? fields.paymentTrigger.value : null,
      hours: fields.paymentTrigger.value ? fields.paymentHours.value : null,
    };
    for (const [name, value] of Object.entries(mapping)) {
      const control = form.current.elements.namedItem(name);
      if (value !== null && (control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) control.value = value;
    }
    const negotiable = form.current.elements.namedItem("negotiable");
    if (fields.negotiable.value && negotiable instanceof HTMLInputElement) negotiable.checked = fields.negotiable.value === "yes";
    setError("");
    setSuggestion(undefined);
  }
  return <div className="ai-controls">
    <button className="button secondary" type="button" disabled={busy} onClick={() => void extract()}>
      <Sparkles size={16} /> {t(busy ? "Reading statement…" : "Draft fields with Gemini")}
    </button>
    {error && <p className="error-inline" role="alert">{t(error)}</p>}
    {suggestion && <div className="ai-result">
      <p><T>Live Gemini draft. Review the source phrases before applying fields.</T></p>
      <ul>{Object.entries(suggestion.result.fields).filter(([, field]) => field.value).map(([name, field]) =>
        <li key={name}>{name.replace(/([A-Z])/g, " $1")}: <strong>{field.value}</strong> · “{field.evidence}”</li>)}</ul>
      <ul>{suggestion.result.questions.map((question, index) => <li key={index}>{question}</li>)}</ul>
      <button className="button secondary" type="button" onClick={apply}><T>Apply suggested fields</T></button>
    </div>}
  </div>;
}

const recommendations = {
  "review-current": "Review the feasible proposal with the buyer and farmers.",
  "request-price": "Ask the buyer to review the gross price against the calculated payout shortfall.",
  "request-stock": "Look for a confirmed replacement lot and recalculate shared freight.",
  "review-terms": "Review the terms named in the calculation before publishing.",
  "compare-market": "Use the dated wholesale records to compare the buyer’s offer, including freight and payment terms.",
};

export function GeminiRecommendation({ selection, fingerprint }: { selection: Selection; fingerprint: string }) {
  const { t } = useLanguage();
  const [result, setResult] = useState<{ action: keyof typeof recommendations; observationIds: string[] }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <div className="ai-controls">
    <button className="button secondary" type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      setError("");
      try {
        const data = await aiRequest<{ recommendation: typeof result; fingerprint: string }>({ task: "recommend", selection, fingerprint });
        if (data.fingerprint === fingerprint) setResult(data.recommendation);
      } catch (problem) { setError(problem instanceof Error ? problem.message : "Review the calculated result."); }
      finally { setBusy(false); }
    }}><Sparkles size={16} /> {t(busy ? "Reviewing terms…" : "Ask Gemini for next steps")}</button>
    {error && <p className="error-inline" role="alert">{t(error)}</p>}
    {result && <div className="ai-result"><p><strong><T>Gemini recommendation</T></strong> · {t(recommendations[result.action])}</p>
      {observations.filter(row => result.observationIds.includes(row.id)).map(row => <p key={row.id}>
        {row.market} · {rupees(row.typical * 100)}/quintal · {row.observed} · <a href={row.source}>MSAMB</a>
      </p>)}</div>}
  </div>;
}
