import { useEffect } from "react";
import type { Id } from "../convex/_generated/dataModel";
import { Navigation } from "./components/Navigation";
import { usePath } from "./lib/router";
import { BoardPage, DemoPage } from "./pages/Board";
import { Groups } from "./pages/Groups";
import { Home } from "./pages/Home";
import { Upload } from "./pages/Upload";

export default function App() {
  const path = usePath();
  const batch = /^\/b\/([a-z0-9]+)$/.exec(path)?.[1];
  const org = /^\/new\/([a-z0-9]+)$/.exec(path)?.[1];

  const title = path === "/demo" ? "Demo batch" : batch ? "Review batch" : org ? "New batch"
    : path === "/groups" ? "My groups" : "Who paid for whom?";
  useEffect(() => { document.title = `Dues Detective | ${title}`; }, [title]);

  const workspace = path === "/demo" ? <DemoPage />
    : batch ? <BoardPage key={batch} batchId={batch as Id<"batches">} />
    : org ? <Upload key={org} orgId={org as Id<"orgs">} />
    : path === "/groups" ? <Groups />
    : null;

  if (!workspace) return <Home />;

  return (
    <div className="min-h-screen">
      <Navigation />
      <main>{workspace}</main>
    </div>
  );
}
