import { useEffect, useState, type ReactNode } from "react";
import folder from "../assets/group-folder.webp";
import { useSession } from "../lib/useSession";
import { Button } from "./ui";
import "./GroupsPending.css";

/** Render the public frame immediately. Keep brief waits free of status messages. */
export function GroupsPending({ fallback }: { fallback?: ReactNode }) {
  const { loading } = useSession();
  const [wait, setWait] = useState<"brief" | "slow" | "stalled">("brief");
  useEffect(() => {
    const slow = window.setTimeout(() => setWait("slow"), 1200);
    const stalled = window.setTimeout(() => setWait("stalled"), 10_000);
    return () => {
      window.clearTimeout(slow);
      window.clearTimeout(stalled);
    };
  }, []);

  if (fallback && wait !== "brief") return fallback;
  return (
    <div className="workspace-frame group-library">
      <header className="mb-8"><h1 className="page-title">Your groups</h1></header>
      <div className="surface group-pending">
        <div className="group-placeholder" aria-hidden="true">
          <img width="840" height="740" src={folder} alt="" />
          <div><span /><span /></div>
        </div>
        <div className="perforation" aria-hidden="true" />
        <div className="group-progress" role="status">
          {wait === "brief" ? (
            <div className="group-placeholder-lines" aria-hidden="true"><span /><span /></div>
          ) : wait === "slow" ? (
            <><p>{loading ? "Checking your sign-in…" : "Loading your groups…"}</p><div className="group-spinner" aria-hidden="true" /></>
          ) : (
            <>
              <p>This is taking longer than usual.</p>
              <Button onClick={() => window.location.reload()}>Try again</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
