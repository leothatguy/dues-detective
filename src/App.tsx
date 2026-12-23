import type { Id } from "../convex/_generated/dataModel";
import { Button, Mark } from "./components/ui";
import { go, usePath } from "./lib/router";
import { useSession } from "./lib/useSession";
import { BoardPage, DemoPage } from "./pages/Board";
import { Groups } from "./pages/Groups";
import { Home } from "./pages/Home";
import { Upload } from "./pages/Upload";

export default function App() {
  const path = usePath();
  const session = useSession();
  const batch = /^\/b\/([a-z0-9]+)$/.exec(path)?.[1];
  const org = /^\/new\/([a-z0-9]+)$/.exec(path)?.[1];

  return (
    <div className="min-h-screen">
      <nav className="sticky top-0 z-20 border-b border-rule bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <a href="/" onClick={(e) => { e.preventDefault(); go("/"); }} className="flex items-center gap-2.5">
            <Mark />
            <span className="font-display text-lg font-semibold tracking-tight">Dues Detective</span>
          </a>
          <span className="flex-1" />
          <Button kind="ghost" size="sm" onClick={() => go("/demo")}>Demo</Button>
          {session.enabled && session.signedIn && <Button kind="ghost" size="sm" onClick={() => go("/groups")}>My groups</Button>}
          {session.enabled && !session.loading && (
            session.signedIn
              ? <Button size="sm" onClick={session.signOut}>Sign out</Button>
              : <Button size="sm" onClick={session.signIn}>Sign in</Button>
          )}
        </div>
      </nav>
      <main>
        {path === "/demo" ? <DemoPage />
          : batch ? <BoardPage batchId={batch as Id<"batches">} />
          : org ? <Upload orgId={org as Id<"orgs">} />
          : path === "/groups" ? <Groups />
          : <Home />}
      </main>
    </div>
  );
}
