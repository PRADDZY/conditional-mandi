"use client";

import { T } from "./language";

import { useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, Boxes, ClipboardList, LayoutDashboard, Leaf, PackageOpen, RotateCcw, Store, Truck } from "lucide-react";
import type { Board } from "../server/board";
import { request } from "./client";
import type { Send } from "./client";
import { useCommands } from "./command-controller";
import { dateTime, kg, rateLabel, rupees } from "./format";
import { LotForm, OfferForm } from "./forms";
import { FulfilmentPanel } from "./fulfilment";
import { LanguagePicker, LanguageProvider, useLanguage } from "./language";
import { MarketPanel } from "./market";
import { AgreementPanel, ProposalBuilder, Qty, stageNames } from "./shipment";

const labels = {
  desk: { title: "Shipment desk", icon: LayoutDashboard },
  lots: { title: "Produce lots", icon: Boxes },
  build: { title: "Build a proposal", icon: Truck },
  agreements: { title: "Agreements", icon: ClipboardList },
  market: { title: "Market and buyers", icon: Store },
  audit: { title: "Activity log", icon: Activity },
} as const;
type Tab = keyof typeof labels;

const subtitles: Record<Tab, string> = {
  desk: "Coordinate stock, terms and transport for your next collective sale.",
  lots: "Review farmer declarations and confirm stock before including it in a shipment.",
  build: "Work out which quantities and terms the group can accept.",
  agreements: "Review the current terms, track approvals and confirm pickup.",
  market: "Compare sourced wholesale observations, buyer offers and evidence.",
  audit: "See who recorded each change and when.",
};

export default function Workspace() {
  return <LanguageProvider><WorkspaceApp /></LanguageProvider>;
}

function WorkspaceApp() {
  const { t } = useLanguage();
  const [board, setBoard] = useState<Board | null>(null);
  const [demoOnly, setDemoOnly] = useState(false);
  const [tab, setTab] = useState<Tab>("desk");
  const [sessionBusy, setSessionBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [revisionId, setRevisionId] = useState<string>();
  const [selectionId, setSelectionId] = useState<string>();
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  async function load() {
    const data = await request<{ workspace: Board | null; demoOnly?: boolean }>();
    setBoard(data.workspace);
    setDemoOnly(Boolean(data.demoOnly));
  }

  const commands = useCommands({ actorId: board?.actor.id, refresh: load, onAcknowledged: (command, receipt) => {
    if (command.type === "publish" && receipt.entityId) {
      setSelectionId(receipt.entityId);
      setTab("agreements");
    }
  } });
  const busy = sessionBusy || commands.blocked;
  const phase = commands.state.phase;
  const send: Send = commands.submit;
  const sameActor = phase !== "uncertain" || board?.actor.id === commands.state.record.envelope.actorId;
  const originalActor = phase === "uncertain" ? commands.state.record.envelope.actorId : undefined;
  const showingPublished = (phase === "refreshing" || phase === "refresh-failed")
    && commands.state.record?.envelope.command.type === "publish";
  const feedback = "message" in commands.state ? commands.state.message : error;
  const refreshing = phase === "refreshing";
  const commandNotice = refreshing ? "Saved. Refreshing the workspace…" : phase === "saved" ? "Saved to the workspace." : notice;
  useEffect(() => { heading.current?.focus(); }, [tab]);

  useEffect(() => {
    let cancelled = false;
    request<{ workspace: Board | null; demoOnly?: boolean }>().then(data => {
      if (!cancelled) {
        setBoard(data.workspace);
        setDemoOnly(Boolean(data.demoOnly));
      }
    })
      .catch(problem => { if (!cancelled) setError(String(problem.message)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function act(body: unknown, message: string) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setSessionBusy(true);
    setError("");
    setNotice("");
    commands.clearFeedback();
    try {
      await request(body);
      await load();
      setNotice(message);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not finish this action.");
      return false;
    } finally {
      setSessionBusy(false);
      inFlight.current = false;
    }
  }

  function go(next: Tab) {
    if (next === "build") setRevisionId(undefined);
    setTab(next);
    setNotice("");
    setError("");
    commands.clearFeedback();
  }

  if (!board) return <main className="welcome">
    <div className="welcome-shell">
      <div className="spread"><a className="brand" href="/"><span className="brand-icon"><Leaf size={21} /></span> Conditional Mandi</a>
        <LanguagePicker /></div>
      <div className="welcome-grid"><section>
        <h1><T>Better terms for a shared shipment.</T></h1>
        <p><T>Bring farmer commitments, buyer offers and freight costs together. See who can join a shipment and what changes when a lot drops out.</T></p>
        <button className="button primary big" disabled={sessionBusy || loading}
          onClick={() => void act({ action: "demo" }, "Sample workspace opened.")}>
          {t(loading ? "Loading workspace…" : "Open sample workspace")} <ArrowRight size={20} />
        </button>
        {!demoOnly && !loading && <details className="entry-form"><summary><T>Join with an invitation</T></summary><form onSubmit={event => {
          event.preventDefault();
          void act({ action: "invite", code: new FormData(event.currentTarget).get("code") }, "Workspace opened.");
        }}><label className="field"><span><T>Invitation code</T></span><input name="code" autoComplete="off" required /></label>
          <button className="button secondary" disabled={sessionBusy}><T>Join workspace</T></button></form></details>}
        {feedback && <p className="error-inline" role="alert">{t(feedback)}</p>}
      </section><aside className="welcome-demo" aria-label="Example shipment">
        <div className="group"><div className="icon-box"><Truck size={23} /></div><span><T>Sample onion shipment</T></span></div>
        <strong className="display-number">520 <span>kg</span></strong><p><T>Confirmed stock at one hub</T></p>
        <div className="meter"><span style={{ width: "73%" }} /></div>
        <div className="spread compact"><span><T>Buyer minimum</T></span><strong>500 kg</strong></div>
        <div className="spread compact"><span><T>Farmer terms</T></span><strong><T>4 whole lots</T></strong></div>
      </aside></div>
    </div>
  </main>;

  const staff = board.actor.role === "coordinator";
  const current = board.agreements.find(item => item.id === selectionId) ?? (showingPublished ? undefined : board.agreements[0]);
  const revision = board.agreements.find(item => item.id === revisionId);
  const nav = (Object.keys(labels) as Tab[]).filter(key => (key !== "build" || staff)
    && (key !== "lots" || board.actor.role !== "buyer"));
  const active = nav.includes(tab) ? tab : "agreements";
  const reported = board.lots.filter(lot => lot.state === "active" && !lot.held_by).reduce((sum, lot) => sum + lot.terms.grams, 0);
  const activeLots = board.lots.filter(lot => lot.state === "active").length;
  return <div className="app-shell">
    <a className="skip" href="#workspace-main"><T>Skip to workspace</T></a>
    <aside className="sidebar">
      <button className="brand" aria-label="Conditional Mandi" onClick={() => go("desk")}><span className="brand-icon"><Leaf size={18} /></span>
        <span>Conditional <br />Mandi</span>
      </button>
      <div className="workspace-name"><span className="workspace-avatar">NG</span><div><strong>{board.workspaceName}</strong>
        <small>{t(board.demo ? "Sample workspace" : "FPO workspace")}</small></div></div>
      <nav aria-label={t("Workspace navigation")}>
        {nav.map(key => {
          const Icon = labels[key].icon;
          return <button key={key} className={active === key ? "nav-item selected" : "nav-item"}
            aria-current={active === key ? "page" : undefined} onClick={() => go(key)}>
            <Icon size={18} /><span>{t(labels[key].title)}</span>
          </button>;
        })}
      </nav>
      {board.demo && <button className="nav-item reset" disabled={busy} onClick={() => {
        if (window.confirm("Reset this sample workspace and its recorded changes?")) {
          setRevisionId(undefined);
          setSelectionId(undefined);
          setTab("desk");
          void act({ action: "reset" }, "Sample workspace reset.");
        }
      }}><RotateCcw size={16} /> <span><T>Reset sample</T></span></button>}
    </aside>
    <div className="main-column">
      <header className="topbar">
        <div className="status-context"><span className="online-dot" />{t(board.demo ? "Sample data" : "Workspace")}</div>
        {board.demo ? <label className="role-picker"><span><T>View as</T></span><select aria-label={t("Sample role")} value={board.actor.id}
          disabled={sessionBusy || (commands.blocked && sameActor)}
          onChange={event => void act({ action: "switch", actorId: event.target.value }, "Sample role changed.")}>
          {board.people.map(person => <option value={person.id} key={person.id}
            disabled={phase === "uncertain" && person.id !== originalActor && person.id !== board.actor.id}>
            {person.name} · {t(person.role)}</option>)}
        </select></label> : <span>{board.actor.name} · {t(board.actor.role)}</span>}
        <LanguagePicker />
      </header>
      <main id="workspace-main" className="main-content">
        <div className="page-intro"><h1 tabIndex={-1} ref={heading}>{t(labels[active].title)}</h1><p>{t(subtitles[active])}</p></div>
        {feedback && <div className="feedback danger" role="alert">{t(feedback)}
          {phase === "uncertain" && <div className="actions">
            <button className="button secondary" disabled={sessionBusy || !sameActor}
              onClick={() => void commands.retry()}><T>Retry last action</T></button>
            <button className="button secondary" disabled={sessionBusy} onClick={() => {
              void load().catch(problem => setError(String(problem.message)));
            }}><T>Check signed-in role</T></button>
          </div>}
          {(phase === "refresh-failed" || phase === "conflict") && <button className="button secondary"
            disabled={sessionBusy} onClick={() => void commands.retry()}><T>Refresh workspace</T></button>}
        </div>}
        <div className="live" aria-live="polite">{t(sessionBusy || phase === "sending" ? "Submitting…" : commandNotice)}</div>
        {active === "desk" && <>
          <section className="summary-grid" aria-label="Shipment summary">
            <div className="summary-card"><div className="icon-box"><Boxes size={19} /></div>
              <span><T>Unreserved stock</T></span><strong><Qty grams={reported} /></strong><small>{t("{count} active lots in view", { count: activeLots })}</small></div>
            <div className="summary-card"><div className="icon-box"><ClipboardList size={19} /></div>
              <span><T>Accepted quantity</T></span><strong><Qty grams={current?.ready.acceptedGrams ?? 0} /></strong>
              <small>{current ? t("Current proposal · v{version}", { version: current.version }) : t("Awaiting a proposal")}</small></div>
            <div className="summary-card featured"><div className="icon-box"><Truck size={19} /></div>
              <span><T>Pickup status</T></span><strong className="status-large">{t(current ? stageNames[current.ready.status] : "Plan a shipment")}</strong>
              <small>{current?.offer.hub ?? t("Select buyer and freight terms")}</small></div>
          </section>
          <div className="columns dashboard-columns">
            <section className="panel">
              <div className="panel-header spread"><div><h2><T>Whole lots</T></h2><p><T>Confirmed availability and draft entries.</T></p></div>
                {board.actor.role !== "buyer" && <button className="text-button" onClick={() => go("lots")}><T>View lots</T> <ArrowRight size={16} /></button>}
              </div>
              {board.lots.length ? <div className="small-list">
                {board.lots.slice().sort((a, b) => actorName(board, a.farmer_id).localeCompare(actorName(board, b.farmer_id))).slice(0, 6)
                  .map(lot => <div key={lot.id}><span className="person-mark">{actorName(board, lot.farmer_id).slice(0, 1)}</span>
                    <div><strong>{actorName(board, lot.farmer_id)}</strong><small>{lot.terms.variety}</small></div>
                    <strong><Qty grams={lot.terms.grams} /></strong><span className="pill">{t(lot.held_by ? "Reserved" : lot.state.replace("_", " "))}</span></div>)}
              </div> : <p className="empty">Your role has no produce lots to review.</p>}
            </section>
            <section className="panel next-action">
              <div className="icon-box"><Truck size={22} /></div>
              <h2>{t(current ? "Current agreement" : "Assemble a shipment")}</h2>
              <p>{current ? current.offer.name : t("Compare buyer rates and shared freight across the selected whole lots.")}</p>
              {current && <><span>{t(current.review.headline.label)}</span>
                <strong className="display-number">{rupees(current.review.headline.paise)}</strong></>}
              <button className="button primary" onClick={() => go(current ? "agreements" : staff ? "build" : "agreements")}>
                {t(current ? "Review agreement" : staff ? "Build a proposal" : "Open agreements")} <ArrowRight size={17} />
              </button>
            </section>
          </div>
        </>}
        {active === "build" && <ProposalBuilder key={revision?.id ?? "new"} board={board} busy={busy} send={send} revision={revision} />}
        {active === "lots" && <Lots board={board} send={send} busy={busy} />}
        {active === "market" && <MarketPanel board={board} send={send} busy={busy} />}
        {active === "agreements" && <>
          {board.agreements.length > 1 && <label className="field agreement-picker"><span><T>Proposal to review</T></span>
            <select value={current?.id} onChange={event => setSelectionId(event.target.value)}>
              {board.agreements.map(item => <option value={item.id} key={item.id}>{item.offer.name} · v{item.version} · {kg(item.candidate.grams)} kg</option>)}
            </select>
          </label>}
          {current ? <>
            <AgreementPanel key={current.id + current.version} board={board} agreement={current} send={send} busy={busy}
              onRevise={() => { setRevisionId(current.id); setTab("build"); }} />
            <FulfilmentPanel key={"fulfilment" + current.id + current.version} board={board} agreement={current} send={send} busy={busy} />
            </>
            : showingPublished ? <section className="panel empty"><p><T>Refresh to view the saved proposal.</T></p></section>
            : <section className="panel empty"><PackageOpen size={28} /><h2><T>No agreements yet</T></h2>
              <p><T>Published proposals appear here for the parties to review.</T></p>
              {staff && <button className="button primary" onClick={() => go("build")}><T>Build a proposal</T> <ArrowRight size={17} /></button>}</section>}
          {board.actor.role === "buyer" && <div className="panel buyer-offer"><OfferForm board={board} send={send} busy={busy} /></div>}
        </>}
        {active === "audit" && <section className="panel">
          <div className="table-scroll" tabIndex={0} role="region" aria-label={t("Activity log")}><table><thead><tr><th scope="col"><T>Action</T></th><th scope="col"><T>Actor</T></th><th scope="col"><T>Time (IST)</T></th>
            <th scope="col"><T>Version</T></th></tr></thead><tbody>{board.audit.map(event =>
              <tr key={event.id}><th scope="row">{event.event.replace(/([A-Z])/g, " $1")}</th>
                <td>{actorName(board, event.actor_id)}</td><td>{dateTime(event.created_at)}</td><td>{event.data.version ?? "—"}</td></tr>)}
          </tbody></table></div>{!board.audit.length && <p className="empty"><T>No recorded actions yet.</T></p>}
        </section>}
      </main>
    </div>
  </div>;
}

function actorName(board: Board, id: string) {
  return board.people.find(person => person.id === id)?.name ?? "Member";
}

function Lots({ board, busy, send }: { board: Board; busy: boolean; send: Send }) {
  const { t } = useLanguage();
  const editable = board.actor.role === "coordinator" || board.actor.role === "farmer";
  return <>
    {editable && <div className="panel lot-entry"><LotForm board={board} send={send} busy={busy} /></div>}
    <div className="lot-grid">
      {board.lots.slice().sort((a, b) => actorName(board, a.farmer_id).localeCompare(actorName(board, b.farmer_id))).map(lot => {
        const context = { lotId: lot.id, version: lot.version };
        const owner = lot.farmer_id === board.actor.id;
        return <article className="panel lot" key={lot.id + lot.version}>
          <div className="panel-header spread"><div><h2>{actorName(board, lot.farmer_id)}</h2><p>{lot.terms.variety} · {lot.terms.quality}</p></div>
            <span className={`pill ${lot.state === "active" ? "good" : ""}`}>{t(lot.held_by ? "Reserved" : lot.state.replace("_", " "))}</span></div>
          <dl className="term-list">
            <div><dt><T>Whole lot</T></dt><dd><Qty grams={lot.terms.grams} /></dd></div>
            <div><dt><T>Minimum net rate</T></dt><dd>{rateLabel(lot.terms.minimum)}</dd></div>
            <div><dt><T>Pickup window (IST)</T></dt><dd>{dateTime(lot.terms.from)} – {dateTime(lot.terms.until)}</dd></div>
            <div><dt><T>Payment</T></dt><dd>{t("Within {hours} h of {trigger}", { hours: lot.terms.payment.hours, trigger: t(lot.terms.payment.trigger) })}</dd></div>
          </dl>
          {lot.terms.statement && <blockquote>{lot.terms.statement}</blockquote>}
          {lot.terms.negotiable && <p className="muted">{t("The farmer is open to discussing changes.")}</p>}
          {lot.state === "draft" && <p className="muted">{lot.understood_at ? t("Statement confirmed · availability pending")
            : t("Recorded by {name} · farmer confirmation pending", { name: actorName(board, lot.recorded_by) })}</p>}
          {editable && (owner || board.actor.role === "coordinator") && <div className="actions">
            {lot.state === "draft" && owner && (lot.understood_at
              ? <button className="button primary" disabled={busy} onClick={() => void send({ type: "confirmLot", ...context })}><T>Confirm availability</T></button>
              : <button className="button primary" disabled={busy} onClick={() => void send({ type: "understandLot", ...context })}><T>Confirm statement</T></button>)}
            {lot.state === "active" && <button className="button secondary" disabled={busy}
              onClick={() => void send({ type: "withdrawLot", ...context })}><T>Withdraw lot</T></button>}
          </div>}
          {editable && lot.state !== "handed_over" && <LotForm board={board} send={send} busy={busy} lot={lot} />}
        </article>;
      })}
    </div>
    {!board.lots.length && <p className="empty"><T>No lots recorded for this role.</T></p>}
  </>;
}
