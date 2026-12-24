import { useAction, useMutation, useQuery } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import folder from "../assets/group-folder.webp";
import { Button, Chip } from "../components/ui";
import { plural } from "../lib/format";
import { go } from "../lib/router";
import { useSession } from "../lib/useSession";
import "./Files.css";
import "./Groups.css";

type Org = NonNullable<ReturnType<typeof useQuery<typeof api.orgs.mine>>>[number];

export function Groups() {
  const session = useSession();
  const orgs = useQuery(api.orgs.mine, session.signedIn ? {} : "skip");

  if (session.loading || (session.signedIn && orgs === undefined)) {
    return (
      <GroupSpread>
        <div className="grid justify-items-center gap-6 text-center" role="status">
          <h1>{session.loading ? "Checking your sign-in…" : "Loading your groups…"}</h1>
          <div className="group-spinner" aria-hidden="true" />
        </div>
      </GroupSpread>
    );
  }
  if (!session.enabled || !session.signedIn || !orgs) {
    return (
      <GroupSpread>
        <h1>{session.enabled ? "Sign in to your workspace" : "Sign-in is unavailable"}</h1>
        <p className="group-intro">
          {session.enabled ? "Match bank transfers to members and pick up where you left off."
            : "You can still try a batch with a fictional club’s member list and bank transfers."}
        </p>
        <div className="group-actions">
          {session.enabled && <Button kind="primary" onClick={session.signIn}>Sign in <Arrow /></Button>}
          <Button kind={session.enabled ? "quiet" : "primary"} onClick={() => go("/demo")}>Try the demo batch</Button>
        </div>
        {session.enabled && <PrivateNote />}
      </GroupSpread>
    );
  }
  if (!orgs.length) {
    return (
      <GroupSpread>
        <h1>Your groups</h1>
        <p className="group-intro mb-6">Start with the name of your club, cooperative or association.</p>
        <CreateGroup />
      </GroupSpread>
    );
  }

  return (
    <div className="workspace-frame">
      <header className="mb-7">
        <h1 className="page-title">Your groups</h1>
        <p className="mt-2 text-soft">Open a batch to keep working or start one for a new period.</p>
      </header>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="grid min-w-0 gap-6">
          {orgs.slice().reverse().map((org) => <Group key={org._id} org={org} />)}
        </div>
        <aside className="min-w-0 lg:pl-3 lg:pt-2">
          <CreateGroup />
          <p className="mt-3 text-sm text-soft">Use a separate group for each club or association. Only you can open its batches.</p>
        </aside>
      </div>
    </div>
  );
}

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 10h14m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PrivateNote() {
  return (
    <p className="group-private">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
        <rect x="2.75" y="7" width="10.5" height="7.5" rx="1.75" />
        <path d="M5 7V4.5a3 3 0 0 1 6 0V7M8 10v1.75" />
      </svg>
      Your groups are private to you.
    </p>
  );
}

function GroupSpread({ children }: { children: ReactNode }) {
  return (
    <div className="group-stage">
      <div className="group-spread">
        <div className="group-art" aria-hidden="true">
          <div className="group-folder">
            <img src={folder} width="840" height="740" alt="" />
          </div>
        </div>
        <div className="group-panel">{children}</div>
      </div>
    </div>
  );
}

function CreateGroup() {
  const session = useSession();
  const create = useMutation(api.orgs.create);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (creating || !name.trim()) return;
    setCreating(true);
    setError("");
    setCreated("");
    try {
      await create({ name: name.trim(), ownerName: session.name });
      setCreated(name.trim());
      setName("");
    } catch {
      setError("Could not create this group. Check your connection and try again.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <form className="w-full" onSubmit={add} aria-busy={creating}>
      <h2 className="text-xl font-semibold tracking-tight">Create a group</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <input className="files-field min-w-0 flex-[1_1_12rem]" value={name} disabled={creating} required maxLength={80}
          onChange={(e) => setName(e.target.value)} aria-label="Group name" placeholder="Group name" />
        <Button kind="primary" type="submit" disabled={creating || !name.trim()}>{creating ? "Creating…" : "Create"}</Button>
      </div>
      {error && <p className="mt-2 text-sm text-brick" role="alert">{error}</p>}
      {created && <p className="mt-2 text-sm text-pine" role="status">Created {created}.</p>}
    </form>
  );
}

function Group({ org }: { org: Org }) {
  return (
    <section className="surface files-sheet">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-[1_1_14rem]">
          <p className="kicker">{plural(org.batches.length, "batch", "batches")}</p>
          <h2 className="mt-1 text-2xl font-semibold leading-tight tracking-tight">{org.name}</h2>
        </div>
        <Button kind="primary" onClick={() => go(`/new/${org._id}`)}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
          New batch
        </Button>
      </header>
      <div className="perforation mt-5" aria-hidden="true" />
      <ul className="divide-y divide-rule">
        {org.batches.map((batch) => (
          <li key={batch._id}>
            <a href={`/b/${batch._id}`} onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
              e.preventDefault();
              go(e.currentTarget.pathname);
            }} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-4 hover:text-action">
              <div className="min-w-0 flex-[1_1_10rem]">
                <p className="font-medium">{batch.period || batch.name}</p>
                {batch.period && batch.name !== org.name && <p className="text-sm text-soft">{batch.name}</p>}
              </div>
              {batch.question ? <Chip tone="amber">Questions open</Chip> : <Chip tone="slate">Nothing to ask</Chip>}
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="ml-auto text-action" aria-hidden="true">
                <path d="M2 9h14m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            </a>
          </li>
        ))}
      </ul>
      {!org.batches.length && <p className="py-5 text-soft">No batch yet. Start with your member list and bank export.</p>}
      <SheetSettings org={org} />
    </section>
  );
}

function SheetSettings({ org }: { org: Org }) {
  const setSheet = useMutation(api.orgs.setSheet);
  const connect = useAction(api.sheets.connect);
  const confirm = useAction(api.sheets.confirm);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [signInUrl, setSignInUrl] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState<"connect" | "confirm" | "save" | null>(null);
  const orgId = org._id;

  const run = async (action: NonNullable<typeof pending>) => {
    if (pending) return;
    setExpanded(true);
    setPending(action);
    setNote("");
    setError("");
    try {
      if (action === "connect") {
        setSignInUrl("");
        const url = await connect({ orgId });
        if (!url.startsWith("https://")) throw new Error();
        // Keep a manual link for browsers that block a tab after an async call.
        setSignInUrl(url);
        window.open(url, "_blank", "noopener");
        setNote("Finish in the new tab, then press “I have connected”.");
      } else if (action === "confirm") {
        const ok = await confirm({ orgId });
        if (ok) {
          setSignInUrl("");
          setNote("Connected.");
        } else {
          setError("Not connected yet.");
        }
      } else {
        await setSheet({ orgId, sheetUrl: link.trim() });
        setLink("");
        setNote("Sheet linked.");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      if (message.includes("Google Sheets is not switched on")) setError("Google Sheets is not switched on for this site yet.");
      else if (message.includes("Paste the full link")) setError("Paste the full link to a Google Sheet.");
      else setError("Could not update Google Sheets. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="border-t border-rule pt-3 text-sm" aria-busy={!!pending}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="inline-flex min-h-11 items-center gap-2 font-medium text-action" aria-expanded={expanded} disabled={!!pending} onClick={() => setExpanded(!expanded)}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" className={expanded ? "rotate-180" : ""}>
            <path d="m2 5 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          {org.sheetId ? "Google Sheets settings" : org.sheetConnected ? "Link a Google Sheet" : "Google Sheets (optional)"}
        </button>
        {org.sheetConnected ? <Chip tone="pine">Google connected</Chip> : (
          <Button size="sm" disabled={!!pending} onClick={() => void run("connect")}>
            {pending === "connect" ? "Connecting…" : "Connect Google"}
          </Button>
        )}
      </div>
      {expanded && (
        <div className="mt-2">
          <p className="text-soft">Add each report as a new tab in a sheet you own. Composio handles Google sign-in. This site never sees your Google password.</p>
          {signInUrl && !org.sheetConnected && (
            <p className="mt-2">No new tab? <a href={signInUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-action underline underline-offset-2">Open the Google sign-in page</a>.</p>
          )}
          {!org.sheetConnected && (
            <Button size="sm" className="mt-2" disabled={!!pending} onClick={() => void run("confirm")}>
              {pending === "confirm" ? "Checking…" : "I have connected"}
            </Button>
          )}
          <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (link.trim()) void run("save"); }}>
            <label className="block font-medium">
              {org.sheetId ? "Change the linked sheet" : "Google Sheet link"}
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={org.sheetId ? "Sheet linked. Paste a new link to change it" : "Paste the link to your Google Sheet"}
                className="files-field mt-2 block w-full" disabled={!!pending} />
            </label>
            <Button className="mt-2" size="sm" type="submit" disabled={!!pending || !link.trim()}>{pending === "save" ? "Saving…" : "Save"}</Button>
          </form>
          {error && <p className="mt-2 text-brick" role="alert">{error}</p>}
          {note && <p className="mt-2 text-pine" role="status">{note}</p>}
        </div>
      )}
    </div>
  );
}
