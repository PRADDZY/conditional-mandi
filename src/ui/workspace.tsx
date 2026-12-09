"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, Boxes, ClipboardList, LayoutDashboard, Leaf, PackageOpen, RotateCcw, Truck } from "lucide-react";
import type { Board } from "../server/board";
import type { Command, Envelope } from "../server/contracts";
import { request, RequestError } from "./client";
import type { Send } from "./client";
import { dateTime, kg, rateLabel, rupees } from "./format";
import { LotForm, OfferForm } from "./forms";
import { FulfilmentPanel } from "./fulfilment";
import { AgreementPanel, ProposalBuilder, Qty, stageNames } from "./shipment";

const labels = {
  desk: { title: "Shipment desk", icon: LayoutDashboard },
  lots: { title: "Produce lots", icon: Boxes },
  build: { title: "Build a proposal", icon: Truck },
  agreements: { title: "Agreements", icon: ClipboardList },
  audit: { title: "Activity log", icon: Activity },
} as const;
type Tab = keyof typeof labels;

const subtitles: Record<Tab, string> = {
  desk: "Coordinate stock, terms and transport for your next collective sale.",
  lots: "Review farmer declarations and confirm stock before including it in a shipment.",
  build: "Work out which quantities and terms the group can accept.",
  agreements: "Review the current terms, track approvals and confirm pickup.",
  audit: "See who recorded each change and when.",
};

export default function Workspace() {
  const [board, setBoard] = useState<Board | null>(null);
  const [tab, setTab] = useState<Tab>("desk");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [retryable, setRetryable] = useState(false);
  const [revisionId, setRevisionId] = useState<string>();
  const [selectionId, setSelectionId] = useState<string>();
  const inFlight = useRef(false);
  const retry = useRef<Envelope | null>(null);

  async function load() {
    const data = await request<{ workspace: Board | null }>();
    setBoard(data.workspace);
  }

  useEffect(() => {
    let cancelled = false;
    request<{ workspace: Board | null }>().then(data => { if (!cancelled) setBoard(data.workspace); })
      .catch(problem => { if (!cancelled) setError(String(problem.message)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function act(body: unknown, message: string, envelope?: Envelope) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setRetryable(false);
    retry.current = envelope ?? null;
    try {
      await request(body);
      await load();
      retry.current = null;
      setNotice(message);
      return true;
    } catch (problem) {
      const isUncertain = !(problem instanceof RequestError) || problem.status >= 500;
      setRetryable(isUncertain && Boolean(envelope));
      setError(problem instanceof Error ? problem.message : "Could not finish this action.");
      return false;
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  const send: Send = (command: Command) => {
    if (!board) return Promise.resolve(false);
    const envelope = { actorId: board.actor.id, key: crypto.randomUUID(), command };
    return act({ action: "command", envelope }, "Saved to the workspace.", envelope);
  };

  function go(next: Tab) {
    if (next === "build") setRevisionId(undefined);
    setTab(next);
    setNotice("");
    setError("");
  }

  if (!board) return <main className="welcome">
    <div className="welcome-shell">
      <a className="brand" href="/"><span className="brand-icon"><Leaf size={21} /></span> Conditional Mandi</a>
      <div className="welcome-grid"><section>
        <h1>Better terms for a shared shipment.</h1>
        <p>Bring farmer commitments, buyer offers and freight costs together. See who can join a shipment and what changes when a lot drops out.</p>
        <button className="button primary big" disabled={busy || loading}
          onClick={() => void act({ action: "demo" }, "Sample workspace opened.")}>
          {loading ? "Loading workspace…" : "Open sample workspace"} <ArrowRight size={20} />
        </button>
        <details className="entry-form"><summary>Join with an invitation</summary><form onSubmit={event => {
          event.preventDefault();
          void act({ action: "invite", code: new FormData(event.currentTarget).get("code") }, "Workspace opened.");
        }}><label className="field"><span>Invitation code</span><input name="code" autoComplete="off" required /></label>
          <button className="button secondary" disabled={busy}>Join workspace</button></form></details>
        {error && <p className="error-inline" role="alert">{error}</p>}
      </section><aside className="welcome-demo" aria-label="Example shipment">
        <div className="group"><div className="icon-box"><Truck size={23} /></div><span>Sample onion shipment</span></div>
        <strong className="display-number">520 <span>kg</span></strong><p>Confirmed stock at one hub</p>
        <div className="meter"><span style={{ width: "73%" }} /></div>
        <div className="spread compact"><span>Buyer minimum</span><strong>500 kg</strong></div>
        <div className="spread compact"><span>Farmer terms</span><strong>4 whole lots</strong></div>
      </aside></div>
    </div>
  </main>;

  const staff = board.actor.role === "coordinator";
  const current = board.agreements.find(item => item.id === selectionId) ?? board.agreements[0];
  const revision = board.agreements.find(item => item.id === revisionId);
  const nav = (Object.keys(labels) as Tab[]).filter(key => (key !== "build" || staff)
    && (key !== "lots" || board.actor.role !== "buyer"));
  const active = nav.includes(tab) ? tab : "agreements";
  const reported = board.lots.filter(lot => lot.state === "active" && !lot.held_by).reduce((sum, lot) => sum + lot.terms.grams, 0);
  const activeLots = board.lots.filter(lot => lot.state === "active").length;
  return <div className="app-shell">
    <a className="skip" href="#workspace-main">Skip to workspace</a>
    <aside className="sidebar">
      <button className="brand" onClick={() => go("desk")}><span className="brand-icon"><Leaf size={18} /></span>
        <span>Conditional<br />Mandi</span>
      </button>
      <div className="workspace-name"><span className="workspace-avatar">NG</span><div><strong>{board.workspaceName}</strong>
        <small>{board.demo ? "Sample workspace" : "FPO workspace"}</small></div></div>
      <nav aria-label="Workspace navigation">
        {nav.map(key => {
          const Icon = labels[key].icon;
          return <button key={key} className={active === key ? "nav-item selected" : "nav-item"}
            aria-current={active === key ? "page" : undefined} onClick={() => go(key)}>
            <Icon size={18} /><span>{labels[key].title}</span>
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
      }}><RotateCcw size={16} /> <span>Reset sample</span></button>}
    </aside>
    <div className="main-column">
      <header className="topbar">
        <div className="status-context"><span className="online-dot" />{board.demo ? "Sample data" : "Workspace"}</div>
        {board.demo ? <label className="role-picker"><span>View as</span><select aria-label="Sample role" value={board.actor.id}
          disabled={busy} onChange={event => void act({ action: "switch", actorId: event.target.value }, "Sample role changed.")}>
          {board.people.map(person => <option value={person.id} key={person.id}>{person.name} · {person.role}</option>)}
        </select></label> : <span>{board.actor.name} · {board.actor.role}</span>}
      </header>
      <main id="workspace-main" className="main-content">
        <div className="page-intro"><h1>{labels[active].title}</h1><p>{subtitles[active]}</p></div>
        {error && <div className="feedback danger" role="alert">{error}
          {retryable && <button className="button secondary" disabled={busy} onClick={() => {
            const envelope = retry.current;
            if (envelope) void act({ action: "command", envelope }, "Saved to the workspace.", envelope);
          }}>Retry last action</button>}
        </div>}
        <div className="live" aria-live="polite">{busy ? "Submitting…" : notice}</div>
        {active === "desk" && <>
          <section className="summary-grid" aria-label="Shipment summary">
            <div className="summary-card"><div className="icon-box"><Boxes size={19} /></div>
              <span>Unreserved stock</span><strong><Qty grams={reported} /></strong><small>{activeLots} active lots in view</small></div>
            <div className="summary-card"><div className="icon-box"><ClipboardList size={19} /></div>
              <span>Accepted quantity</span><strong><Qty grams={current?.ready.acceptedGrams ?? 0} /></strong>
              <small>{current ? `Current proposal · v${current.version}` : "Awaiting a proposal"}</small></div>
            <div className="summary-card featured"><div className="icon-box"><Truck size={19} /></div>
              <span>Pickup status</span><strong className="status-large">{current ? stageNames[current.ready.status] : "Plan a shipment"}</strong>
              <small>{current?.offer.hub ?? "Select buyer and freight terms"}</small></div>
          </section>
          <div className="columns dashboard-columns">
            <section className="panel">
              <div className="panel-header spread"><div><h2>Whole lots</h2><p>Confirmed availability and draft entries.</p></div>
                {board.actor.role !== "buyer" && <button className="text-button" onClick={() => go("lots")}>View lots <ArrowRight size={16} /></button>}
              </div>
              {board.lots.length ? <div className="small-list">
                {board.lots.slice().sort((a, b) => actorName(board, a.farmer_id).localeCompare(actorName(board, b.farmer_id))).slice(0, 6)
                  .map(lot => <div key={lot.id}><span className="person-mark">{actorName(board, lot.farmer_id).slice(0, 1)}</span>
                    <div><strong>{actorName(board, lot.farmer_id)}</strong><small>{lot.terms.variety}</small></div>
                    <strong><Qty grams={lot.terms.grams} /></strong><span className="pill">{lot.held_by ? "Reserved" : lot.state.replace("_", " ")}</span></div>)}
              </div> : <p className="empty">Your role has no produce lots to review.</p>}
            </section>
            <section className="panel next-action">
              <div className="icon-box"><Truck size={22} /></div>
              <h2>{current ? "Current agreement" : "Assemble a shipment"}</h2>
              <p>{current ? current.offer.name : "Compare buyer rates and shared freight across the selected whole lots."}</p>
              {current && <strong className="display-number">{rupees(current.candidate.netPaise)}</strong>}
              <button className="button primary" onClick={() => go(current ? "agreements" : staff ? "build" : "agreements")}>
                {current ? "Review agreement" : staff ? "Build a proposal" : "Open agreements"} <ArrowRight size={17} />
              </button>
            </section>
          </div>
        </>}
        {active === "build" && <ProposalBuilder key={revision?.id ?? "new"} board={board} busy={busy} send={send} revision={revision}
          onPublished={() => { setSelectionId(revision?.id); go("agreements"); }} />}
        {active === "lots" && <Lots board={board} send={send} busy={busy} />}
        {active === "agreements" && <>
          {board.agreements.length > 1 && <label className="field agreement-picker"><span>Proposal to review</span>
            <select value={current?.id} onChange={event => setSelectionId(event.target.value)}>
              {board.agreements.map(item => <option value={item.id} key={item.id}>{item.offer.name} · v{item.version} · {kg(item.candidate.grams)} kg</option>)}
            </select>
          </label>}
          {current ? <>
            <AgreementPanel key={current.id + current.version} board={board} agreement={current} send={send} busy={busy}
              onRevise={() => { setRevisionId(current.id); setTab("build"); }} />
            <FulfilmentPanel key={"fulfilment" + current.id + current.version} board={board} agreement={current} send={send} busy={busy} />
            </>
            : <section className="panel empty"><PackageOpen size={28} /><h2>No agreements yet</h2>
              <p>Published proposals appear here for the parties to review.</p>
              {staff && <button className="button primary" onClick={() => go("build")}>Build a proposal <ArrowRight size={17} /></button>}</section>}
          {board.actor.role === "buyer" && <div className="panel buyer-offer"><OfferForm board={board} send={send} busy={busy} /></div>}
        </>}
        {active === "audit" && <section className="panel">
          <div className="table-scroll"><table><thead><tr><th scope="col">Action</th><th scope="col">Actor</th><th scope="col">Time (IST)</th>
            <th scope="col">Version</th></tr></thead><tbody>{board.audit.map(event =>
              <tr key={event.id}><th scope="row">{event.event.replace(/([A-Z])/g, " $1")}</th>
                <td>{actorName(board, event.actor_id)}</td><td>{dateTime(event.created_at)}</td><td>{event.data.version ?? "—"}</td></tr>)}
          </tbody></table></div>{!board.audit.length && <p className="empty">No recorded actions yet.</p>}
        </section>}
      </main>
    </div>
  </div>;
}

function actorName(board: Board, id: string) {
  return board.people.find(person => person.id === id)?.name ?? "Member";
}

function Lots({ board, busy, send }: { board: Board; busy: boolean; send: Send }) {
  const editable = board.actor.role === "coordinator" || board.actor.role === "farmer";
  return <>
    {editable && <div className="panel lot-entry"><LotForm board={board} send={send} busy={busy} /></div>}
    <div className="lot-grid">
      {board.lots.slice().sort((a, b) => actorName(board, a.farmer_id).localeCompare(actorName(board, b.farmer_id))).map(lot => {
        const context = { lotId: lot.id, version: lot.version };
        const owner = lot.farmer_id === board.actor.id;
        return <article className="panel lot" key={lot.id + lot.version}>
          <div className="panel-header spread"><div><h2>{actorName(board, lot.farmer_id)}</h2><p>{lot.terms.variety} · {lot.terms.quality}</p></div>
            <span className={`pill ${lot.state === "active" ? "good" : ""}`}>{lot.held_by ? "Reserved" : lot.state.replace("_", " ")}</span></div>
          <dl className="term-list">
            <div><dt>Whole lot</dt><dd><Qty grams={lot.terms.grams} /></dd></div>
            <div><dt>Minimum net rate</dt><dd>{rateLabel(lot.terms.minimum)}</dd></div>
            <div><dt>Pickup window (IST)</dt><dd>{dateTime(lot.terms.from)} – {dateTime(lot.terms.until)}</dd></div>
            <div><dt>Payment</dt><dd>Within {lot.terms.payment.hours} h of {lot.terms.payment.trigger}</dd></div>
          </dl>
          {lot.terms.statement && <blockquote>{lot.terms.statement}</blockquote>}
          {lot.state === "draft" && <p className="muted">{lot.understood_at ? "Statement confirmed · availability pending"
            : `Recorded by ${actorName(board, lot.recorded_by)} · farmer confirmation pending`}</p>}
          {editable && (owner || board.actor.role === "coordinator") && <div className="actions">
            {lot.state === "draft" && owner && (lot.understood_at
              ? <button className="button primary" disabled={busy} onClick={() => void send({ type: "confirmLot", ...context })}>Confirm availability</button>
              : <button className="button primary" disabled={busy} onClick={() => void send({ type: "understandLot", ...context })}>Confirm statement</button>)}
            {lot.state === "active" && <button className="button secondary" disabled={busy}
              onClick={() => void send({ type: "withdrawLot", ...context })}>Withdraw lot</button>}
          </div>}
          {editable && lot.state !== "handed_over" && <LotForm board={board} send={send} busy={busy} lot={lot} />}
        </article>;
      })}
    </div>
    {!board.lots.length && <p className="empty">No lots recorded for this role.</p>}
  </>;
}
