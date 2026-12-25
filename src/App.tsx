import { useQuery } from "convex/react";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { Navigation } from "./components/Navigation";
import { Button, Mark } from "./components/ui";
import { GroupsPending } from "./components/GroupsPending";
import { periodRoute, type PeriodTarget } from "./lib/periodRoute";
import { usePath } from "./lib/router";
import { useGroups } from "./lib/useGroups";
import { useSession } from "./lib/useSession";
import { Home } from "./pages/Home";

const BoardPage = lazy(() => import("./pages/Board").then((page) => ({ default: page.BoardPage })));
const DemoPage = lazy(() => import("./pages/Board").then((page) => ({ default: page.DemoPage })));
const Challenge = lazy(() => import("./pages/Challenge").then((page) => ({ default: page.Challenge })));
const Groups = lazy(() => import("./pages/Groups").then((page) => ({ default: page.Groups })));
const Join = lazy(() => import("./pages/Join"));
const Upload = lazy(() => import("./pages/Upload").then((page) => ({ default: page.Upload })));
const Reply = lazy(() => import("./pages/Reply"));

export function ReplyPage() {
  return (
    <Suspense fallback={<main className="workspace-frame" role="status">Opening reply…</main>}>
      <Reply />
    </Suspense>
  );
}

export default function App() {
  const path = usePath();
  const groups = useGroups(path === "/groups");
  const batch = periodRoute(path);
  const org = /^\/new\/([a-z0-9]+)$/.exec(path)?.[1];

  const title = path === "/demo" ? "Demo" : batch ? "Dues period" : org ? "New dues period"
    : path === "/challenge" ? "Matching challenge" : path === "/groups" ? "My groups"
    : path === "/join" ? "Invitation" : "Who paid for whom?";
  useEffect(() => { document.title = `Dues Detective | ${title}`; }, [title]);

  if (batch) return <ReviewBatch key={batch.id} target={batch} batchId={batch.id as Id<"batches">} />;
  if (org) return <NewBatch key={org} orgId={org as Id<"orgs">} />;
  if (path === "/demo") return <Workspace><DemoPage /></Workspace>;
  if (path === "/challenge") return <Workspace><Challenge /></Workspace>;
  if (path === "/groups") return <Workspace fallback={<GroupsPending />}><Groups orgs={groups} /></Workspace>;
  if (path === "/join") return <Workspace><Join /></Workspace>;
  return <Home />;
}

// Each route shares one subscription between its header and its page.
function NewBatch({ orgId }: { orgId: Id<"orgs"> }) {
  const session = useSession();
  const org = useQuery(api.orgs.get, session.signedIn ? { orgId } : "skip");
  return <Workspace group={org?.name}><Upload org={org} /></Workspace>;
}

function ReviewBatch({ batchId, target }: { batchId: Id<"batches">; target: PeriodTarget }) {
  const data = useQuery(api.batches.board, { batchId });
  return <Workspace group={data?.orgName}><BoardPage batchId={batchId} target={target} data={data} /></Workspace>;
}

function Workspace({ group, fallback, children }: { group?: string; fallback?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <Navigation group={group} />
      <main>
        <Suspense fallback={fallback ?? <div className="workspace-frame text-soft" role="status">Opening workspace…</div>}>
          {children}
        </Suspense>
      </main>
    </div>
  );
}

export function Crashed() {
  return (
    <div className="mx-auto max-w-lg px-6 py-24 text-center">
      <span className="mb-5 inline-flex text-cobalt"><Mark /></span>
      <h1 className="page-title">This page couldn’t load.</h1>
      <p className="mt-3 text-soft">Reload the page and check your last change before trying it again.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button kind="primary" onClick={() => window.location.reload()}>Reload</Button>
        <Button href="/">Back home</Button>
      </div>
    </div>
  );
}
