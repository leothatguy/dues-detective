import { lazy, Suspense, useEffect } from "react";
import type { Id } from "../convex/_generated/dataModel";
import { Navigation } from "./components/Navigation";
import { Button, Mark } from "./components/ui";
import { GroupsPending } from "./components/GroupsPending";
import { usePath } from "./lib/router";
import { useGroups } from "./lib/useGroups";
import { Home } from "./pages/Home";

const BoardPage = lazy(() => import("./pages/Board").then((page) => ({ default: page.BoardPage })));
const DemoPage = lazy(() => import("./pages/Board").then((page) => ({ default: page.DemoPage })));
const Groups = lazy(() => import("./pages/Groups").then((page) => ({ default: page.Groups })));
const Upload = lazy(() => import("./pages/Upload").then((page) => ({ default: page.Upload })));

export default function App() {
  const path = usePath();
  const groups = useGroups(path === "/groups");
  const batch = /^\/b\/([a-z0-9]+)$/.exec(path)?.[1];
  const org = /^\/new\/([a-z0-9]+)$/.exec(path)?.[1];

  const title = path === "/demo" ? "Demo batch" : batch ? "Review batch" : org ? "New batch"
    : path === "/groups" ? "My groups" : "Who paid for whom?";
  useEffect(() => { document.title = `Dues Detective | ${title}`; }, [title]);

  const workspace = path === "/demo" ? <DemoPage />
    : batch ? <BoardPage key={batch} batchId={batch as Id<"batches">} />
    : org ? <Upload key={org} orgId={org as Id<"orgs">} />
    : path === "/groups" ? <Groups orgs={groups} />
    : null;

  if (!workspace) return <Home />;

  return (
    <div className="min-h-screen">
      <Navigation />
      <main>
        <Suspense fallback={path === "/groups" ? <GroupsPending /> : <div className="workspace-frame text-soft" role="status">Opening workspace…</div>}>
          {workspace}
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
        <a className="control control-quiet" href="/">Back home</a>
      </div>
    </div>
  );
}
