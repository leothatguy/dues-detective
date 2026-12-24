import { go, usePath } from "../lib/router";
import { useSession } from "../lib/useSession";
import { Button, Mark } from "./ui";

export function Navigation({ opening = false }: { opening?: boolean }) {
  const session = useSession();
  const path = usePath();
  return (
    <nav aria-label="Main" className={opening ? "opening-nav" : "sticky top-0 z-20 border-b border-rule bg-white/95 backdrop-blur"}>
      <meta name="theme-color" content={opening ? "#0c1228" : "#ffffff"} />
      <div className={opening ? "opening-links" : "nav-frame"}>
        <a href="/" onClick={(e) => { e.preventDefault(); go("/"); }} className={`mr-auto flex items-center gap-2 ${session.signedIn ? "account-brand" : ""}`}>
          <Mark />
          <span className={opening ? "" : "brand-name font-geist text-xl font-bold tracking-tighter"}>Dues Detective</span>
        </a>
        <Button kind="ghost" size="sm" className={opening ? "opening-demo" : ""} aria-current={path === "/demo" ? "page" : undefined} onClick={() => go("/demo")}>Demo</Button>
        {session.enabled && !session.loading && (
          session.signedIn ? (
            <>
              <Button kind="ghost" size="sm" aria-current={path === "/groups" ? "page" : undefined} onClick={() => go("/groups")}>My groups</Button>
              <Button size="sm" onClick={session.signOut}>Sign out</Button>
            </>
          ) : path !== "/groups" && <Button kind={opening ? "quiet" : "primary"} size="sm" onClick={session.signIn}>Sign in</Button>
        )}
      </div>
    </nav>
  );
}
