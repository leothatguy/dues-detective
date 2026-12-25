import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { reportSnapshot } from "../../shared/collections";
import { BatchUpdates } from "../components/board/BatchUpdates";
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

type Tab = "review" | "transfers" | "members" | "ledgers" | "report" | "activity";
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

export function BoardPage({ batchId, token, onRestart, data }: {
  batchId: Id<"batches">; token?: string; onRestart?: () => void; data: BoardData | null | undefined;
}) {
  const session = useSession();
  const give = useMutation(api.answers.give);
  const undoAnswer = useMutation(api.answers.undo);
  const remove = useMutation(api.batches.remove);
  const [tab, setTab] = useState<Tab>("review");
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
        setMessage(undo ? "Answer undone. The batch has been checked again." : "Answer saved.");
        if (panel.current?.dataset.view === "review") {
          panel.current.focus({ preventScroll: true });
          if (panel.current.getBoundingClientRect().top < 65) panel.current.scrollIntoView({ block: "start" });
        }
      } catch (e) {
        setError(e instanceof ConvexError && typeof e.data === "string" ? e.data
          : "The change could not be saved. Check your connection and the current batch, then try again.");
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

  if (data === undefined || (data === null && session.loading)) return <Loading text="Opening the batch…" />;
  if (!data) {
    return <Notice title="This batch is unavailable" body="It may have been deleted or belong to a different account. Demo copies expire after 24 hours."
      action={<Button kind="primary" onClick={onRestart ?? (() => go(session.signedIn ? "/groups" : "/demo"))}>
        {onRestart ? "Start a new demo" : session.signedIn ? "My groups" : "Open the demo"}
      </Button>} />;
  }

  const discard = async () => {
    if (writing.current || !window.confirm("Delete this batch, its member list, reports and answers? This cannot be undone.")) return;
    await withWrite(async () => {
      try {
        await remove({ batchId });
        go("/groups");
      } catch {
        setError("Could not delete the batch. Check your connection and try again.");
      }
    });
  };

  const changeView = (next: Tab, initialFilter?: Exception) => {
    if (next === tab) return;
    setFilter(initialFilter);
    setDetails(false);
    setTab(next);
    setMessage("");
    setError("");
    document.getElementById(`tab-${next}`)?.focus({ preventScroll: true });
    if (tabs.current && tabs.current.getBoundingClientRect().top < 65) tabs.current.scrollIntoView({ block: "start" });
  };
  const { batch, transfers, members } = data;
  const disputed = data.run?.batchVersion === batch.version && data.run.status === "disagreed";
  return (
    <Board.Provider value={ctx}>
      <div className="workspace-frame board-page">
        <header className="board-heading">
          <div className="batch-meta">
            <span className="kicker">{data.isDemo ? "Demo batch" : "Dues batch"}</span>
            <span>{batch.period}</span>
            {!data.isDemo && batch.name && batch.name !== data.orgName && <span className="mobile-group">{data.orgName}</span>}
            {data.isDemo && <span className="hidden sm:inline">Fictional club · Private copy</span>}
          </div>
          <h1>{batch.name || data.orgName}</h1>
          <div className={data.isDemo ? "board-actions" : "board-actions period-actions"}>
            {!data.isDemo && <BatchUpdates saved={(message) => {
              changeView("review");
              setMessage(message);
            }} />}
            {onRestart && <Button size="sm" disabled={pending} onClick={() => {
              if ((!data.answers.length && !data.reports.length) || window.confirm("Start over with a fresh demo? This replaces your demo answers and reports.")) onRestart();
            }}>Start over</Button>}
            {!data.isDemo && <Button size="sm" kind="danger" disabled={pending} onClick={() => void discard()}>Delete batch</Button>}
          </div>
        </header>
        <div ref={tabs}>
          <Tabs<Tab> value={tab} onChange={(id) => changeView(id)} items={[
            { id: "review", label: "Review" },
            { id: "transfers", label: "Transfers", count: transfers.length },
            { id: "members", label: "Members", count: members.length },
            { id: "ledgers", label: "Two ledgers" },
            { id: "report", label: "Report", count: data.reports.length < 10 ? data.reports.length || undefined : undefined },
            { id: "activity", label: "Activity", count: data.answers.length || undefined },
          ]} />
        </div>
        <button className="summary-toggle" aria-expanded={details} aria-controls="batch-details" onClick={() => setDetails(!details)}>
          <span className="text-left">
            {plural(transfers.length, "transfer")} · {plural(members.length, "member")}
            {!details && <CompactCheck />}
          </span>
          <strong>{details ? "Hide details −" : "Batch details +"}</strong>
        </button>
        {error && <div role="alert" className="save-error">{error}<button onClick={() => setError("")}>Dismiss</button></div>}
        {disputed && <p role="alert" className="mt-3 font-medium text-brick">The two checks disagree. Review the affected payments before sending reminders.</p>}
        <div className="board-layout">
          <div ref={panel} id="batch-panel" role="tabpanel" tabIndex={-1} aria-labelledby={`tab-${tab}`} data-view={tab}>
            <div role="status" className={tab === "review" && message === "Answer saved." ? "sr-only" : "text-sm font-medium text-pine empty:hidden mb-3"}>{message}</div>
            {tab === "review" && <Review disputed={disputed} changeView={changeView} />}
            {tab === "transfers" && <Transfers initialFilter={filter} />}
            {tab === "members" && <Members />}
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

function Review({ disputed, changeView }: {
  disputed: boolean;
  changeView: (next: Tab, filter?: Exception) => void;
}) {
  const { data: { batch, transfers }, transfer } = useBoard();
  if (batch.solvedVersion !== batch.version) return <Loading text="Checking the updated batch…" />;

  const q = batch.question;
  const options = q ? reviewOptions(q, transfer.get(q.transferId)?.mark ?? null) : [];
  const incomplete = disputed || !batch.complete || transfers.some((t) => t.mark?.label === "needsQuestion");
  const exceptions = transfers.filter((t) => t.mark?.label === "fitsNoOne" || t.mark?.label === "conflict");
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
            <h2>{!transfers.length ? "Ready for the first payment" : incomplete ? "Some matches still need review" : "Nothing left to ask"}</h2>
            <p className="mt-1 text-sm text-soft">{!transfers.length
              ? "Choose Add payment when money comes in. You can also add members during this period."
              : incomplete ? "Check the transfers and assumptions before relying on these results."
              : "You can save a report of the current member statuses."}</p>
          </div>
          {incomplete && <Button onClick={() => changeView("transfers")}>Review transfers</Button>}
        </section>
      )}
      {exceptions.length > 0 && <Exceptions rows={exceptions} onInspect={(label) => changeView("transfers", label)} />}
      {!options.length && <Button onClick={() => changeView("report")}>View report</Button>}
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
  const { data: { members, transfers }, statement: { totals } } = useBoard();
  const count = (label: string) => transfers.filter((t) => t.mark?.label === label).length;
  const stats = [
    ["Placed", count("placed"), "bg-cobalt"],
    ["Does not matter", count("doesNotMatter"), "bg-rule-strong"],
    ["Needs a question", count("needsQuestion"), "bg-amber"],
    ["Fits no one", count("fitsNoOne"), "bg-brick"],
    ["Conflict", count("conflict"), "bg-brick"],
    ["Not dues", count("notDues"), "bg-slate"],
  ] as const;
  return (
    <section className="batch-stats">
      <h2 className="flex items-baseline justify-between gap-2 font-semibold">Transfers<span className="num text-sm">{transfers.length}</span></h2>
      <div aria-hidden="true" className="my-4 flex h-2 gap-px overflow-hidden rounded-sm">
        {stats.map(([label, n, color]) => n > 0 && <span key={label} className={color} style={{ flexGrow: n }} />)}
      </div>
      <dl>
        {stats.map(([label, n, color], i) => (n > 0 || i < 4) && (
          <div key={label} className="flex items-center gap-2 py-1 text-sm">
            <span className={`size-2 shrink-0 rounded-sm ${color}`} aria-hidden="true" />
            <dt className="flex-1 text-soft">{label}</dt>
            <dd className="num font-medium">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="perforation my-4" />
      <h3 className="flex items-baseline justify-between gap-2 font-semibold">Members<span className="num text-sm">{members.length}</span></h3>
      <p className="mt-2 text-sm leading-relaxed text-soft">
        <span>{totals.paid} paid for certain</span> · {totals.partPaid > 0 && <>{totals.partPaid} part paid · </>}
        <span>{totals.undecided} undecided</span> · {totals.unpaid} not paid
      </p>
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
            <strong>{label === "fitsNoOne" ? "Fits no one" : "Conflict"} →</strong>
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
