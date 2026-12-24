import { useEffect, useId, useRef, useState } from "react";
import { accountLabel } from "../lib/account";
import { go } from "../lib/router";
import { useWorkspaceLink } from "../lib/useWorkspaceLink";
import "./AccountMenu.css";

export function AccountMenu() {
  const { session, link } = useWorkspaceLink();
  const { label, initials } = accountLabel(session.name, session.email);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const badge = <span className="account-badge" aria-hidden="true">{initials}</span>;
  const choose = (action: () => void) => {
    setOpen(false);
    trigger.current?.focus();
    action();
  };
  return (
    <div className="account" ref={root}>
      <button className="account-toggle" ref={trigger} aria-controls={id} aria-expanded={open}
        aria-label={label === "Account" ? label : `Account, ${label}`} onClick={() => setOpen(!open)}>
        {badge}
        <span className="account-name" dir="auto">{label}</span>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <div id={id} hidden={!open} className="account-panel">
        <div className="account-identity">
          {badge}
          <div className="min-w-0">
            <strong className="block font-semibold" dir="auto">{label}</strong>
            {session.email && <span className="text-xs text-faint" dir="ltr">{session.email}</span>}
          </div>
        </div>
        <button {...link} onClick={() => choose(link.onClick)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h7l2 3h9v12H3z" /></svg>
          Your groups
        </button>
        <button onClick={() => choose(() => go("/demo"))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m10 8 6 4-6 4z" /></svg>
          Try the demo
        </button>
        <button onClick={() => choose(session.signOut)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4H4v16h7m-1-8h11m-4-4 4 4-4 4" /></svg>
          Sign out
        </button>
      </div>
    </div>
  );
}
