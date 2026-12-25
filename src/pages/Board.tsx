import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { reportSnapshot } from "../../shared/collections";
import { periodPath, type PeriodTarget, type PeriodView as Tab } from "../lib/periodRoute";
import { periodProgress } from "../lib/periodProgress";
import { OpenBalances } from "../components/board/OpenBalances";
import { PeriodTools } from "../components/board/PeriodTools";
import { BatchUpdates, type Edit, type SavedChange } from "../components/board/BatchUpdates";
import { Activity } from "../components/board/Activity";
import { Board, useBoard, type BoardContext, type BoardData } from "../components/board/context";
import { Tabs } from "../components/board/Controls";
import { Ledgers } from "../components/board/Ledgers";
import { Members } from "../components/board/Members";
import { LatestAnswer, Question } from "../components/board/Question";
import { Report } from "../components/board/Report";
import { choiceKey, reviewOptions } from "../components/board/review";
import { CompactCheck, Side } from "../components/board/Side";
import { pinBatchDetails } from "../components/board/pinBatchDetails";
import { Transfers } from "../components/board/Transfers";
import { Button, Mark } from "../components/ui";
import { demoToken } from "../lib/demo";
import { money, plural, shortDate } from "../lib/format";
import { go } from "../lib/router";
import { useSession } from "../lib/useSession";
import "./Board.css";

type PrimaryTab = Exclude<Tab, "activity" | "ledgers">;
type Exception = "fitsNoOne" | "conflict";

/** Reopen the visitor's private demo. Strict Mode may run the effect twice. */
export function DemoPage() {
  const start = useMutation(api.batches.startDemo);
  const [demo, setDemo] = useState<{ batchId: Id<"batches">; token: string }>();
  const data = useQuery(api.batches.board, demo ? { batchId: demo.batchId, demoToken: demo.token } : "skip");
  const [error, setError] = useState("");
  const [request, setRequest] = useState({ fresh: false });
  const started = useRef<typeof request | null>(null);

  useEffect(() => {
    if (started.current === request) return;
    started.current = request;
    async function load() {
      try {
        const token = demoToken();
        const batchId = await start({ demoToken: token, fresh: request.fresh });
        setDemo({ batchId, token });
      } catch {
        setError("Check your connection and allow browser storage for this site, then try again.");
      }
    }
    void load();
  }, [request, start]);

  const open = (fresh: boolean) => {
    setError("");
    setDemo(undefined);
    setRequest({ fresh });
  };

  if (error) return <Notice title="The demo could not start" body={error} action={<Button onClick={() => open(false)}>Try again</Button>} />;
  if (!demo) return <Loading text="Opening your private demo…" />;
  return <BoardPage key={demo.batchId} {...demo} data={data} onRestart={() => open(true)} />;
}

export function BoardPage({ batchId, token, onRestart, data, target }: {
  target?: PeriodTarget;
  batchId: Id<"batches">; token?: string; onRestart?: () => void; data: BoardData | null | undefined;
}) {
  const session = useSession();
  const give = useMutation(api.answers.give);
  const undoAnswer = useMutation(api.answers.undo);
  const remove = useMutation(api.batches.remove);
  const [demoTab, setDemoTab] = useState<Tab>("review");
  const tab = target?.view ?? demoTab;
  const [editing, setEditing] = useState<Edit>();
  const edit = target?.form ? { kind: target.form } as Edit : editing;
  const [memberView, setMemberView] = useState<{ household?: string; owing?: boolean; key: number }>({ key: 0 });
  const [filter, setFilter] = useState<Exception>();
  const [details, setDetails] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const writing = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);

  const withWrite = useCallback(async (work: () => Promise<void>) => {
    if (writing.current) return;
    writing.current = true;
    setPending(true);
    setError("");
    setMessage("");
    try {
      await work();
    } finally {
      writing.current = false;
      setPending(false);
    }
  }, []);

  const statement = useMemo(() => data && reportSnapshot(data), [data]);
  const ctx = useMemo<BoardContext | null>(() => {
    if (!data || !statement) return null;
    const run = (work: () => Promise<number>, undo = false) => withWrite(async () => {
      try {
        await work();
        setMessage(undo ? "Answer undone. Balances updated." : "Answer saved.");
        if (panel.current?.dataset.view === "review") {
          panel.current.focus({ preventScroll: true });
          if (panel.current.getBoundingClientRect().top < 65) panel.current.scrollIntoView({ block: "start" });
        }
      } catch (e) {
        setError(e instanceof ConvexError && typeof e.data === "string" ? e.data
          : "The change could not be saved. Check your connection and the current period, then try again.");
      }
    });
    return {
      data, statement, token, busy: pending, withWrite,
      member: new Map(data.members.map((m) => [m._id, m])),
      transfer: new Map(data.transfers.map((t) => [t._id, t])),
      answer: (transferId, kind, memberIds, note) => run(() => give({ batchId, demoToken: token, transferId, kind, memberIds, note })),
      undo: (answerId) => run(() => undoAnswer({ answerId, demoToken: token }), true),
    };
  }, [data, statement, token, pending, batchId, give, undoAnswer, withWrite]);

  if (data === undefined || (data === null && session.loading)) return <Loading text="Opening dues…" />;
  if (!data || !statement) {
    return <Notice title="This period is unavailable" body="It may have been deleted or belong to a different account. Demo copies expire after 24 hours."
      action={<Button kind="primary" onClick={onRestart ?? (() => go(session.signedIn ? "/groups" : "/demo"))}>
        {onRestart ? "Start a new demo" : session.signedIn ? "My groups" : "Open the demo"}
      </Button>} />;
  }

  const discard = async () => {
    if (writing.current || !window.confirm(`Delete ${data.batch.period} for ${data.orgName}, including members, payments, reports and decisions? This cannot be undone.`)) return;
    await withWrite(async () => {
      try {
        await remove({ batchId });
        go("/groups");
      } catch {
        setError("Could not delete the period. Check your connection and try again.");
      }
    });
  };

  const navigate = (next: Tab, replace = false) => {
    if (target) go(periodPath(batchId, next), { replace, keepScroll: true });
    else setDemoTab(next);
  };
  const changeView = (next: Tab, initialFilter?: Exception, owing = false) => {
    if (next === tab) return;
    setFilter(initialFilter);
    setMemberView((prev) => ({ key: prev.key + 1, owing }));
    setDetails(false);
    navigate(next);
    setMessage("");
    setError("");
    (document.getElementById(`tab-${next}`) ?? panel.current)?.focus({ preventScroll: true });
    if (tabs.current && tabs.current.getBoundingClientRect().top < 65) tabs.current.scrollIntoView({ block: "start" });
  };
  const closeForm = () => {
    setEditing(undefined);
    if (target?.form) navigate(tab, true);
  };
  const saved = (result: SavedChange) => {
    setEditing(undefined);
    setDetails(false);
    setFilter(undefined);
    setMemberView((prev) => ({ key: prev.key + 1, household: result.household }));
    navigate(result.view, !!target?.form);
    setMessage(result.message);
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      if (tabs.current && tabs.current.getBoundingClientRect().top < 65) tabs.current.scrollIntoView({ block: "start" });
    });
  };
  const secondary = tab === "activity" || tab === "ledgers";
  const primary: PrimaryTab = secondary ? "review" : tab;
  const { batch, transfers, members } = data;
  const disputed = data.run?.batchVersion === batch.version && data.run.status === "disagreed";
  return (
    <Board.Provider value={ctx}>
      <div className="workspace-frame board-page">
        <header className="board-heading">
          <div className="batch-meta">
            <span className="kicker">{data.isDemo ? "Demo" : data.orgName}</span>
            {data.isDemo ? <span>{batch.period} · Fictional club</span>
              : <span>Opened {new Date(batch._creationTime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>}
          </div>
          <h1>{data.isDemo ? batch.name : batch.period || batch.name}</h1>
          <div className={data.isDemo ? "board-actions" : "board-actions period-actions"}>
            {!data.isDemo && <>
              <Button kind="primary" size="sm" disabled={pending} aria-haspopup="dialog" onClick={() => setEditing({ kind: "payment" })}>Record payment</Button>
              <Button size="sm" disabled={pending} aria-haspopup="dialog" onClick={() => setEditing({ kind: "members" })}>Add members</Button>
            </>}
            {onRestart && <Button size="sm" disabled={pending} onClick={() => {
              if ((!data.answers.length && !data.reports.length) || window.confirm("Start over with a fresh demo? This replaces your demo answers and reports.")) onRestart();
            }}>Start over</Button>}
            <PeriodTools open={changeView} remove={data.isDemo || !data.isOwner ? undefined : () => void discard()}
              addBank={data.isDemo ? undefined : () => setEditing({ kind: "bank" })} />
          </div>
        </header>
        {!data.isDemo && edit && <BatchUpdates edit={edit} close={closeForm} saved={saved} />}
        <div ref={tabs}>
          <Tabs<PrimaryTab> value={primary} onChange={(id) => changeView(id)} items={[
            { id: "review", label: "Review" },
            { id: "members", label: "Members", count: members.length },
            { id: "transfers", label: "Payments", count: transfers.length },
            { id: "report", label: "Report" },
          ]} />
        </div>
        <button className="summary-toggle" aria-expanded={details} aria-controls="batch-details" onClick={() => setDetails(!details)}>
          <span className="text-left">
            {statement.progress.paid} of {members.length} paid · {money(statement.progress.collected)} collected
            {!details && <CompactCheck />}
          </span>
          <strong>{details ? "Hide details −" : "Details +"}</strong>
        </button>
        {error && <div role="alert" className="save-error">{error}<button onClick={() => setError("")}>Dismiss</button></div>}
        {disputed && <p role="alert" className="mt-3 font-medium text-brick">The two checks disagree. Review the affected payments before sending reminders.</p>}
        <div className="board-layout">
          <div ref={panel} id="batch-panel" role="tabpanel" tabIndex={-1} aria-labelledby={`tab-${primary}`} data-view={tab}>
            <div role="status" className={tab === "review" && message === "Answer saved." ? "sr-only" : "text-sm font-medium text-pine empty:hidden mb-3"}>{message}</div>
            {secondary && <Button className="mt-4" kind="link" size="sm" onClick={() => changeView("review")}>← Back to review</Button>}
            {tab === "review" && <Review disputed={disputed} changeView={changeView} edit={setEditing} />}
            {tab === "transfers" && <Transfers initialFilter={filter} />}
            {tab === "members" && <Members key={memberView.key} initialHousehold={memberView.household} owing={memberView.owing}
              onPay={data.isDemo ? undefined : setEditing} />}
            {tab === "ledgers" && <Ledgers />}
            {tab === "report" && <Report />}
            {tab === "activity" && <Activity />}
          </div>
          <div ref={pinBatchDetails} id="batch-details" className={details ? "is-open" : ""}>
            <Summary />
            <Side />
          </div>
        </div>
      </div>
    </Board.Provider>
  );
}

function Review({ disputed, changeView, edit }: {
  edit: (action: Edit) => void;
  disputed: boolean;
  changeView: (next: Tab, filter?: Exception, owing?: boolean) => void;
}) {
  const { data: { batch, transfers, answers }, transfer, statement } = useBoard();
  if (batch.solvedVersion !== batch.version) return <Loading text="Checking payments…" />;

  const q = batch.question;
  const options = q ? reviewOptions(q, transfer.get(q.transferId)?.mark ?? null) : [];
  const incomplete = disputed || !batch.complete || transfers.some((t) => t.mark?.label === "needsQuestion");
  const exceptions = transfers.filter((t) => t.mark?.label === "fitsNoOne" || t.mark?.label === "conflict");
  const status = periodProgress(statement.progress, transfers.length, incomplete);
  const showSummary = !options.length && (incomplete || !exceptions.length);
  // Clear the staged selection if a second check removes or reorders the options.
  const key = [batch.version, q?.transferId, ...options.map(choiceKey)].join("|");

  return (
    <div className="space-y-5">
      <LatestAnswer />
      {options.length > 0 && <Question key={key} options={options} />}
      {showSummary && (
        <section className="review-end">
          <div>
            <h2>{status.title}</h2>
            <p className="mt-1 text-sm text-soft">{status.detail}</p>
          </div>
          {status.action === "payments" && <Button onClick={() => changeView("transfers")}>Check payments</Button>}
          {status.action === "owing" && <Button onClick={() => changeView("members", undefined, true)}>See who owes</Button>}
          {status.action === "members" && <Button onClick={() => changeView("members")}>View members</Button>}
          {status.action === "report" && <Button onClick={() => changeView("report")}>View report</Button>}
        </section>
      )}
      {showSummary && !batch.demoSessionId && (status.action === "members" || status.action === "owing") && (
        <OpenBalances onPay={(m) => edit({ kind: "payment", memberId: m._id })} />
      )}
      {exceptions.length > 0 && <Exceptions rows={exceptions} onInspect={(label) => changeView("transfers", label)} />}
      {answers.length > 0 && <Button kind="link" size="sm" onClick={() => changeView("activity")}>View activity &amp; undo →</Button>}
      {batch.demoSessionId && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule py-5">
          <div><h3 className="font-semibold">What if three more people pay later?</h3>
            <p className="text-sm text-soft">Try a seven-person family without changing this demo.</p></div>
          <Button onClick={() => go("/challenge")}>Try the challenge</Button>
        </div>
      )}
    </div>
  );
}

function Summary() {
  const { data: { members }, statement: { progress: t } } = useBoard();
  return (
    <section className="batch-stats">
      <h2 className="font-semibold">Collection progress</h2>
      <p className="mt-2 text-sm text-soft"><strong className="text-ink">{t.paid} of {members.length}</strong> paid in full</p>
      <div aria-hidden="true" className="my-4 flex h-2 overflow-hidden rounded-full">
        <span className="bg-cobalt" style={{ flexGrow: t.collected }} />
        <span className="bg-rule-strong" style={{ flexGrow: t.outstanding }} />
        <span className="bg-amber" style={{ flexGrow: t.unresolved }} />
      </div>
      <dl>
        {([["Collected", t.collected], ["Outstanding", t.outstanding], ["Under review", t.unresolved],
          ...(t.difference ? [[t.difference > 0 ? "Fees and rounding" : "Paid over dues", Math.abs(t.difference)] as const] : []),
          ["Total dues", t.due]] as const).map(([label, n]) => (
          <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm last:mt-2 last:border-t last:border-rule last:pt-3">
            <dt className="text-soft">{label}</dt>
            <dd className="num font-medium">{money(n)}</dd>
          </div>
        ))}
      </dl>
      {t.reviewing > 0 && <p className="mt-3 text-sm text-amber">Check {plural(t.reviewing, "balance")} before following up.</p>}
    </section>
  );
}

function Exceptions({ rows: exceptions, onInspect }: { rows: BoardData["transfers"]; onInspect: (label: Exception) => void }) {
  return (
    <section className="exceptions">
      <h3 className="font-semibold">{plural(exceptions.length, "transfer")} to review separately</h3>
      {(["fitsNoOne", "conflict"] as const).map((label) => {
        const rows = exceptions.filter((t) => t.mark?.label === label);
        if (!rows.length) return null;
        const first = rows[0];
        return (
          <button key={label} onClick={() => onInspect(label)}>
            <span>{first.reference || "Blank reference"} · {shortDate(first.date)} · <span className="num">{money(first.amount)}</span>
              {rows.length > 1 && ` and ${rows.length - 1} more`}</span>
            <strong>{label === "fitsNoOne" ? "Check amount or name" : "Check overlap"} →</strong>
            {rows.length === 1 && first.mark?.why && <span className="basis-full text-sm">{first.mark.why}</span>}
          </button>
        );
      })}
    </section>
  );
}

function Loading({ text }: { text: string }) {
  return <div role="status" className="batch-loading"><Mark />{text}</div>;
}

function Notice({ title, body, action }: { title: string; body: string; action: ReactNode }) {
  return (
    <div className="workspace-frame">
      <div className="mx-auto max-w-xl py-20 text-center">
        <h1 className="page-title">{title}</h1>
        <p className="mt-4 text-soft">{body}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">{action}<Button kind="ghost" onClick={() => go("/")}>Back home</Button></div>
      </div>
    </div>
  );
}
