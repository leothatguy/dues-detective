import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { money, plural } from "../lib/format";
import { go } from "../lib/router";
import { Button, ButtonRow } from "./ui";
import "./GroupDashboard.css";

type Batch = Doc<"batches">;
type Snapshot = NonNullable<FunctionReturnType<typeof api.orgs.collection>>;
type Query = { orgId: Id<"orgs">; batchId: Id<"batches">; member?: string };
const PAGE = 5;
const uploaded = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

function Progress({ totals, ring = false }: { totals: Snapshot["totals"]; ring?: boolean }) {
  const paid = totals.due ? 100 * totals.collected / totals.due : 0;
  const known = totals.due ? 100 * (totals.collected + totals.outstanding) / totals.due : 0;
  const stops = `var(--color-cobalt) ${paid}%, var(--color-rule) ${paid}% ${known}%, var(--review) ${known}%`;
  return ring ? (
    <div className="collection-ring" style={{ background: `conic-gradient(${stops})` }}>
      <div><strong>{Math.floor(paid)}%</strong>collected</div>
    </div>
  ) : <span className="collection-line" aria-hidden="true" style={{ background: `linear-gradient(to right, ${stops})` }} />;
}

function Summary({ batch, query }: { batch: Batch; query: Query }) {
  const snapshot = useQuery(api.orgs.collection, query);
  const t = snapshot?.totals;
  return (
    <section className="collection-summary" aria-label="Collection progress">
      <div className="collection-heading">
        <div>
          <p className="kicker">Collection progress</p>
          <h3>{batch.period || batch.name}</h3>
        </div>
        <Button size="sm" disabled={snapshot === null} onClick={() => go(`/b/${batch._id}`)}>Open batch <span aria-hidden="true">→</span></Button>
      </div>
      <div aria-live="polite">
        {t ? (
          <>
            <div className="collection-breakdown">
              <Progress totals={t} ring />
              <dl>
                <div><dt>Expected</dt><dd>{money(t.due)}</dd></div>
                <div><dt>Collected</dt><dd>{money(t.collected)}</dd></div>
                <div><dt>Outstanding</dt><dd>{money(t.outstanding)}</dd></div>
                <div><dt>Needs review</dt><dd>{money(t.unresolved)}</dd></div>
              </dl>
            </div>
            <p className="mt-4 text-sm text-soft">{t.paid} paid in full · {t.owing} with a balance · {t.reviewing} under review</p>
            {t.reviewing > 0 && (
              <p className="mt-1 text-sm text-amber">
                {snapshot.disputed ? "The two checks disagree. Open the batch to review it."
                  : "Dues under review stay separate until the payment or split is clear."}
              </p>
            )}
          </>
        ) : <p className="py-6 text-soft">{snapshot === null ? "Batch unavailable." : "Checking balances…"}</p>}
      </div>
    </section>
  );
}

function HistoryRow({ batch, query, selected, select }: {
  batch: Batch; query: Query; selected: boolean; select: () => void;
}) {
  const snapshot = useQuery(api.orgs.collection, query);
  const t = snapshot?.totals;
  return (
    <li>
      <button type="button" className="collection-period" aria-pressed={selected} onClick={select}>
        <span>
          <b>{batch.period || batch.name}</b>
          <small>Uploaded {uploaded.format(batch._creationTime)}</small>
        </span>
        {t ? (
          <>
            <span><b className="num">{money(t.collected)}</b> collected <Progress totals={t} /></span>
            <span><b className="num">{money(t.outstanding)}</b> outstanding</span>
          </>
        ) : <span>{snapshot === null ? "Unavailable" : "Loading…"}</span>}
      </button>
      {query.member && snapshot && (
        <div className="collection-results">
          {snapshot.matchCount === 0 && <p>No match in this batch.</p>}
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
  const overview = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Id<"batches">>();
  const [input, setInput] = useState("");
  const [member, setMember] = useState("");
  const [page, setPage] = useState(0);
  const current = Math.min(page, Math.ceil(batches.length / PAGE) - 1);
  const start = current * PAGE;
  const visible = batches.slice(start, start + PAGE);
  const batch = visible.find((b) => b._id === selected) ?? visible[0];
  // Convex shares the selected period's subscription between the summary and its row.
  const query = (batchId: Id<"batches">) => ({ orgId, batchId, ...(member && { member }) });
  const select = (id: Id<"batches">) => {
    setSelected(id);
    const panel = overview.current;
    if (panel && panel.getBoundingClientRect().top < 64) {
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "start" });
    }
  };
  const move = (offset: number) => { setSelected(undefined); setPage(current + offset); };
  return (
    <div className="collection-dashboard">
      <div ref={overview} tabIndex={-1} className="rounded-2xl">
        <Summary batch={batch} query={query(batch._id)} />
      </div>
      <section className="collection-history" aria-label="Payment history">
        <div className="collection-heading">
          <div>
            <h3>Payment history</h3>
            <p className="mt-1 text-sm text-soft">Select a batch to see its totals. Latest uploads first.</p>
          </div>
          <form role="search" onSubmit={(e) => { e.preventDefault(); setMember(input.trim()); setPage(0); setSelected(undefined); }}>
            <input type="search" placeholder="Member name or code" aria-label="Find member" value={input} maxLength={120}
              onChange={(e) => { setInput(e.target.value); if (!e.target.value) setMember(""); }} />
            <Button type="submit" size="sm" disabled={!input.trim()}>Search</Button>
          </form>
        </div>
        {member && (
          <div className="mt-3 flex flex-wrap items-center gap-x-2 text-sm">
            <p role="status">Showing matches for “{member}” in {plural(visible.length, "batch", "batches")}</p>
            <Button size="sm" kind="link" onClick={() => { setInput(""); setMember(""); }}>Clear</Button>
          </div>
        )}
        <ul>{visible.map((b) => (
          <HistoryRow key={b._id} batch={b} query={query(b._id)} selected={batch._id === b._id} select={() => select(b._id)} />
        ))}</ul>
        {batches.length > PAGE && (
          <ButtonRow className="mt-4 justify-end">
            <span className="mr-auto text-sm text-soft">{start + 1} to {start + visible.length} of {batches.length}</span>
            <Button size="sm" disabled={!start} onClick={() => move(-1)}>Newer</Button>
            <Button size="sm" disabled={start + PAGE >= batches.length} onClick={() => move(1)}>Older</Button>
          </ButtonRow>
        )}
      </section>
    </div>
  );
}
