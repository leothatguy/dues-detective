import { useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Activity } from "../components/board/Activity";
import { Board, type BoardContext } from "../components/board/context";
import { Ledgers } from "../components/board/Ledgers";
import { Members } from "../components/board/Members";
import { Question } from "../components/board/Question";
import { Report } from "../components/board/Report";
import { Side } from "../components/board/Side";
import { Transfers } from "../components/board/Transfers";
import { Button, Card, Tabs } from "../components/ui";
import { demoToken } from "../lib/demo";
import { go } from "../lib/router";
import { useSession } from "../lib/useSession";

type Tab = "transfers" | "members" | "ledgers" | "report" | "activity";

/** Reopen the visitor's private demo. Strict Mode may run the effect twice. */
export function DemoPage() {
  const start = useMutation(api.batches.startDemo);
  const [demo, setDemo] = useState<{ batchId: Id<"batches">; token: string }>();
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
  return <BoardPage key={demo.batchId} {...demo} onRestart={() => open(true)} />;
}

export function BoardPage({ batchId, token, onRestart }: { batchId: Id<"batches">; token?: string; onRestart?: () => void }) {
  const data = useQuery(api.batches.board, { batchId, demoToken: token });
  const session = useSession();
  const give = useMutation(api.answers.give);
  const undoAnswer = useMutation(api.answers.undo);
  const remove = useMutation(api.batches.remove);
  const [tab, setTab] = useState<Tab>("transfers");
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");

  const ctx = useMemo<BoardContext | null>(() => {
    if (!data) return null;
    const run = async (work: () => Promise<unknown>) => {
      setPending((n) => n + 1); setError("");
      try { await work(); }
      catch (e) { setError(e instanceof Error ? e.message.replace(/^.*ConvexError: /s, "").split("\n")[0] : "That did not go through."); }
      finally { setPending((n) => n - 1); }
    };
    return {
      data, token, busy: pending > 0,
      member: new Map(data.members.map((m) => [m._id, m])),
      transfer: new Map(data.transfers.map((t) => [t._id, t])),
      answer: (transferId, kind, memberIds, note) => run(() => give({ batchId, demoToken: token, transferId, kind, memberIds, note })),
      undo: (answerId) => run(() => undoAnswer({ answerId, demoToken: token })),
    };
  }, [data, token, pending, batchId, give, undoAnswer]);

  // A signed-in person's batch reads as missing until their session is back, so wait for that.
  if (data === undefined || (data === null && session.loading)) return <Loading text="Opening the batch…" />;
  if (data === null || !ctx) {
    return <Notice title="This batch is not available" body="It may have been deleted, or it belongs to someone else. Demo copies are removed after 24 hours." action={<Button kind="primary" onClick={() => go("/demo")}>Open the demo</Button>} />;
  }

  const count = (label: string) => data.transfers.filter((t) => t.mark?.label === label).length;
  const members = (labels: string[]) => data.members.filter((m) => m.mark && labels.includes(m.mark.label)).length;
  const differ = data.members.filter((m) => m.mark && m.mark.ledgerA !== m.mark.ledgerB).length;
  const stats = [
    { n: count("placed"), label: "placed", tone: "text-pine" },
    { n: count("doesNotMatter"), label: "do not matter", tone: "text-slate" },
    { n: count("needsQuestion"), label: "need a question", tone: "text-amber" },
    { n: count("fitsNoOne") + count("conflict"), label: "fit no one", tone: "text-brick" },
  ];

  return (
    <Board.Provider value={ctx}>
      <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-faint">
              {data.isDemo ? "Demo batch · made-up names · your private copy" : data.orgName}
            </p>
            <h1 className="mt-1 font-display text-3xl leading-tight sm:text-4xl">{data.batch.name}</h1>
            <p className="mt-1 text-sm text-soft">{data.batch.period} · {data.transfers.length} transfers · {data.members.length} members</p>
          </div>
          <div className="flex gap-2">
            {onRestart && <Button size="sm" onClick={onRestart}>Start over</Button>}
            {!data.isDemo && (
              <Button size="sm" kind="danger" onClick={() => { if (window.confirm("Delete this batch, its member list and every answer? This cannot be undone.")) void remove({ batchId }).then(() => go("/groups")); }}>
                Delete batch
              </Button>
            )}
          </div>
        </header>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label} className="px-4 py-3.5">
              <span className={`num block text-3xl font-medium ${s.tone}`}>{s.n}</span>
              <span className="text-xs text-soft">{s.label}</span>
            </Card>
          ))}
        </div>
        <p className="mt-3 text-sm text-soft">
          Members: <strong className="font-medium text-pine">{members(["paid"])} paid for certain</strong>
          {members(["partPaid"]) > 0 && <>, {members(["partPaid"])} part paid</>}
          , <strong className="font-medium text-amber">{members(["depends", "conflict"])} undecided</strong>
          , {members(["unpaid"])} not paid.
          {differ > 0 && <> Two valid ledgers differ on {differ} of them: <button className="font-medium text-plum underline underline-offset-2" onClick={() => setTab("ledgers")}>compare</button>.</>}
        </p>
        {error && <p role="alert" className="mt-3 rounded-lg border border-brick/30 bg-brick-soft px-3 py-2 text-sm text-brick">{error}</p>}

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-6">
            <Question />
            <Card className="px-4 pb-2 sm:px-5">
              <Tabs value={tab} onChange={setTab} items={[
                { id: "transfers", label: "Transfers", count: data.transfers.length },
                { id: "members", label: "Members", count: data.members.length },
                { id: "ledgers", label: "Two ledgers" },
                { id: "report", label: "Report", count: data.reports.length || undefined },
                { id: "activity", label: "Activity", count: data.answers.length || undefined },
              ]} />
              {tab === "transfers" && <Transfers />}
              {tab === "members" && <Members />}
              {tab === "ledgers" && <Ledgers />}
              {tab === "report" && <Report />}
              {tab === "activity" && <Activity />}
            </Card>
          </div>
          <Side />
        </div>
      </div>
    </Board.Provider>
  );
}

function Loading({ text }: { text: string }) {
  return <div className="mx-auto max-w-lg px-6 py-32 text-center text-soft"><div className="mx-auto mb-4 h-6 w-6 animate-spin rounded-full border-2 border-rule-strong border-t-pine" />{text}</div>;
}
function Notice({ title, body, action }: { title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-28 text-center">
      <h1 className="font-display text-3xl">{title}</h1>
      <p className="mt-3 text-soft">{body}</p>
      <div className="mt-6">{action}</div>
    </div>
  );
}
