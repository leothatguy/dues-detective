import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { periodChoices, rememberPeriod, selectedPeriod } from "../lib/dashboardPeriods";
import { money, plural } from "../lib/format";
import { go } from "../lib/router";
import { Button, ButtonRow } from "./ui";
import "./GroupDashboard.css";

type Batch = Doc<"batches">;
type Choice = ReturnType<typeof periodChoices<Batch>>[number];
type Snapshot = NonNullable<FunctionReturnType<typeof api.orgs.collection>>;
type Query = { orgId: Id<"orgs">; batchId: Id<"batches">; member?: string };
const PAGE = 5;

function Progress({ totals }: { totals: Snapshot["totals"] }) {
  const paid = totals.due ? 100 * totals.collected / totals.due : 0;
  const known = totals.due ? 100 * (totals.collected + totals.outstanding) / totals.due : 0;
  const stops = `var(--color-cobalt) ${paid}%, var(--color-rule) ${paid}% ${known}%, var(--review) ${known}%`;
  return <span className="collection-line" aria-hidden="true" style={{ background: `linear-gradient(to right, ${stops})` }} />;
}

function Balances({ snapshot, batch }: { snapshot: Snapshot; batch: Batch }) {
  const t = snapshot.totals;
  const total = t.paid + t.owing + t.reviewing;
  return (
    <>
      <dl className="collection-breakdown">
        <div>
          <dt>Collected</dt>
          <dd>{money(t.collected)} <span>of {money(t.due)}</span></dd>
        </div>
        <div><dt>Outstanding</dt><dd>{money(t.outstanding)}</dd></div>
        <div><dt>Needs review</dt><dd>{money(t.unresolved)}</dd></div>
      </dl>
      <Progress totals={t} />
      <div className="collection-members">
        <p><strong>{t.paid} of {total} paid in full</strong>
          {t.owing > 0 && <> · {t.owing} with a balance</>}
          {t.reviewing > 0 && <> · {t.reviewing} under review</>}
        </p>
        <Button kind="link" size="sm" onClick={() => go(`/b/${batch._id}/members`)}>View members</Button>
      </div>
      {(snapshot.disputed || t.reviewing > 0 || batch.question) && (
        <p className="collection-guidance">
          {snapshot.disputed ? "The payment checks disagree. Review the period before sending reminders."
            : t.reviewing > 0 ? "Amounts under review stay separate. Open the period to check who paid."
            : "Open the period to check a payment match."}
        </p>
      )}
    </>
  );
}

function HistoryRow({ choice, query, selected, select }: {
  choice: Choice; query: Query; selected: boolean; select: () => void;
}) {
  const snapshot = useQuery(api.orgs.collection, query);
  const t = snapshot?.totals;
  return (
    <li>
      <button type="button" className="collection-period" aria-pressed={selected} onClick={select}>
        <span>
          <b>{choice.label}</b>
          <small>{choice.detail || "Created " + choice.stamped}</small>
        </span>
        {t ? (
          <>
            <span><b className="num">{money(t.collected)}</b> collected <Progress totals={t} /></span>
            <span>
              <b className="num">{money(t.outstanding)}</b> outstanding
              {t.unresolved > 0 && <small className="text-amber">{money(t.unresolved)} under review</small>}
            </span>
          </>
        ) : <span>{snapshot === null ? "Unavailable" : "Loading…"}</span>}
      </button>
      {query.member && snapshot && (
        <div className="collection-results">
          {snapshot.matchCount === 0 && <p>No match in this period.</p>}
          {snapshot.rows.map((m) => (
            <div key={m.id}>
              <p><strong>{m.name}</strong> · {m.code}{m.household && ` · ${m.household}`}</p>
              <p>{m.balance === null ? `${money(m.due)} due · Needs review`
                : `${money(m.due - m.balance)} of ${money(m.due)} paid · ${m.balance ? money(m.balance) + " outstanding" : "Paid in full"}`}</p>
            </div>
          ))}
          {snapshot.matchCount > snapshot.rows.length && (
            <p>First {snapshot.rows.length} of {snapshot.matchCount} matches. Use a more specific name or code.</p>
          )}
        </div>
      )}
    </li>
  );
}

export function GroupDashboard({ orgId, batches }: { orgId: Id<"orgs">; batches: Batch[] }) {
  const overview = useRef<HTMLElement>(null);
  const choices = useMemo(() => periodChoices(batches), [batches]);
  const [selected, setSelected] = useState(() => selectedPeriod(orgId, batches)._id);
  const [history, setHistory] = useState(false);
  const [input, setInput] = useState("");
  const [member, setMember] = useState("");
  const [page, setPage] = useState(0);
  const current = Math.min(page, Math.ceil(choices.length / PAGE) - 1);
  const start = current * PAGE;
  const visible = choices.slice(start, start + PAGE);
  // Searching or paging through history must never redirect a payment.
  const index = Math.max(0, choices.findIndex((c) => c.period._id === selected));
  const choice = choices[index];
  const batchId = choice.period._id;
  const snapshot = useQuery(api.orgs.collection, { orgId, batchId });
  const select = (id: string) => {
    const i = choices.findIndex((c) => c.period._id === id);
    if (i < 0) return;
    const next = choices[i].period;
    setSelected(next._id);
    rememberPeriod(orgId, batches[0]._id, next._id);
    setPage(Math.floor(i / PAGE));
  };
  const pickHistory = (id: string) => {
    select(id);
    overview.current?.focus({ preventScroll: true });
    overview.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div className="collection-dashboard">
      <section className="collection-summary" aria-label="Collection progress" tabIndex={-1} ref={overview}>
        <div className="collection-heading">
          <div>
            <p className={index === 0 ? "kicker" : "kicker earlier-period"}>{index === 0 ? "Latest period" : "Earlier period"}</p>
            <h3>{choice.label}</h3>
            {choice.detail && <p className="mt-1 text-sm text-soft">{choice.detail}</p>}
          </div>
          {choices.length > 1 && (
            <div className="period-controls">
              {index > 0 && <Button size="sm" kind="link" onClick={() => select(batches[0]._id)}>Back to latest</Button>}
              <label className="period-switch control control-sm control-quiet">
                Switch period <Chevron />
                <select value={batchId} aria-label="Switch period" onChange={(e) => select(e.target.value)}>
                  {choices.map((c) => <option key={c.period._id} value={c.period._id}>{c.option}</option>)}
                </select>
              </label>
            </div>
          )}
        </div>
        <div aria-live="polite" aria-atomic>
          {snapshot ? <Balances snapshot={snapshot} batch={choice.period} />
            : <p className="py-6 text-soft">{snapshot === null ? "This period is unavailable." : "Checking balances…"}</p>}
        </div>
        <ButtonRow className="collection-actions">
          <Button kind="primary" disabled={snapshot === null} onClick={() => go(`/b/${batchId}/payment`)}>
            <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
            Record payment
          </Button>
          <Button disabled={snapshot === null} onClick={() => go(`/b/${batchId}/members/new`)}>Add members</Button>
          <Button disabled={snapshot === null} onClick={() => go(`/b/${batchId}/report`)}>Export</Button>
          <Button kind="ghost" disabled={snapshot === null} onClick={() => go(`/b/${batchId}`)}>Open period <span aria-hidden="true">→</span></Button>
        </ButtonRow>
      </section>
      <div className="collection-tools">
        <button className="collection-toggle" type="button" aria-expanded={history} onClick={() => {
          if (!history) setPage(Math.floor(index / PAGE));
          setHistory(!history);
        }}>
          <Chevron /> Payment history
        </button>
        <Button kind="quiet" size="sm" onClick={() => go(`/new/${orgId}`)}>Start new period</Button>
      </div>
      {history && (
        <section className="collection-history" aria-label="Payment history">
          <div className="collection-heading">
            <p className="text-sm text-soft">Select a period to view its totals or look up a member across periods.</p>
            <form role="search" onSubmit={(e) => { e.preventDefault(); setMember(input.trim()); setPage(0); }}>
              <input type="search" placeholder="Member name or code" aria-label="Find member" value={input} maxLength={120}
                onChange={(e) => { setInput(e.target.value); if (!e.target.value) setMember(""); }} />
              <Button type="submit" size="sm" disabled={!input.trim()}>Search</Button>
            </form>
          </div>
          {member && (
            <div className="mt-3 flex flex-wrap items-center gap-x-2 text-sm">
              <p role="status">Showing matches for “{member}” in {plural(visible.length, "period")}</p>
              <Button size="sm" kind="link" onClick={() => { setInput(""); setMember(""); }}>Clear</Button>
            </div>
          )}
          <ul>{visible.map((c) => (
            <HistoryRow key={c.period._id} choice={c} query={{ orgId, batchId: c.period._id, ...(member && { member }) }}
              selected={batchId === c.period._id} select={() => pickHistory(c.period._id)} />
          ))}</ul>
          {choices.length > PAGE && (
            <ButtonRow className="mt-4 justify-end">
              <span className="mr-auto text-sm text-soft">{start + 1} to {start + visible.length} of {choices.length}</span>
              <Button size="sm" disabled={!start} onClick={() => setPage(current - 1)}>Newer</Button>
              <Button size="sm" disabled={start + PAGE >= choices.length} onClick={() => setPage(current + 1)}>Older</Button>
            </ButtonRow>
          )}
        </section>
      )}
    </div>
  );
}

function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="m2 5 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
