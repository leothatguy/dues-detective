import { useEffect, useState } from "react";
import { go, usePath } from "../lib/router";
import { useWorkspaceLink } from "../lib/useWorkspaceLink";
import { AccountMenu } from "./AccountMenu";
import { Button, Mark } from "./ui";
import "./Navigation.css";

function Brand() {
  return (
    <a href="/" className="flex items-center gap-2" onClick={(event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      go("/");
    }}>
      <Mark />
      <span>Dues Detective</span>
    </a>
  );
}

export function OpeningNavigation() {
  const { session, openGroups, link } = useWorkspaceLink();
  return (
    <nav aria-label="Main" className="opening-nav">
      <meta name="theme-color" content="#0c1228" />
      <div className="opening-links">
        <Brand />
        <Button kind="ghost" size="sm" className="opening-demo" onClick={() => go("/demo")}>Demo</Button>
        {session.enabled && !session.loading && (
          openGroups ? (
            <>
              <Button kind="ghost" size="sm" {...link}>My groups</Button>
              {session.signedIn && <Button size="sm" onClick={session.signOut}>Sign out</Button>}
            </>
          ) : <Button size="sm" {...link}>Sign in</Button>
        )}
      </div>
    </nav>
  );
}

export function Navigation({ group }: { group?: string }) {
  const { session, openGroups, link } = useWorkspaceLink();
  const path = usePath();
  const [scrolled, setScrolled] = useState(() => window.scrollY > 0);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 0);
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <nav aria-label="Main" className={scrolled ? "workspace-nav is-scrolled" : "workspace-nav"}>
      <meta name="theme-color" content="#ffffff" />
      <div className="nav-frame">
        <Brand />
        {!session.loading && (session.signedIn ? (
          <>
            {path !== "/groups" && (
              <div className="nav-trail">
                <button {...link}>Groups</button>
                {group && <span dir="auto" title={group}>{group}</span>}
              </div>
            )}
            <AccountMenu key={path} />
          </>
        ) : (
          <div className="nav-guest">
            {path !== "/demo" && <Button kind="ghost" size="sm" onClick={() => go("/demo")}>Demo</Button>}
            {session.enabled && path !== "/groups" && (
              <Button size="sm" kind="primary" {...link}>{openGroups ? "My groups" : "Sign in"}</Button>
            )}
          </div>
        ))}
      </div>
    </nav>
  );
}
