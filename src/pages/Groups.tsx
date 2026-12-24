import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
  return <GroupLibrary orgs={orgs} />;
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

function GroupSpread({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <div className="group-stage">
      <div className="group-spread">
        <div className="group-art" aria-hidden="true">
          <div className="group-folder">
            <img src={folder} width="840" height="740" alt="" />
            {name !== undefined && (
              <div className="group-label-plane">
                <div className="group-label">
                  <span>Group name</span>
                  <strong dir="auto" className={name ? "" : "text-faint"}>{name || "Untitled group"}</strong>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="group-panel">{children}</div>
      </div>
    </div>
  );
}

function openGroupDialog(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  dialog.showModal();
  return () => dialog.close();
}

function CreateGroup({ onCreated, onCancel }: { onCreated: (id: Org["_id"]) => void; onCancel?: () => void }) {
  const session = useSession();
  const create = useMutation(api.orgs.create);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (creating || !name.trim()) return;
    setCreating(true);
    setError("");
    try {
      const id = await create({ name: name.trim(), ownerName: session.name });
      onCreated(id);
    } catch {
      setError("Could not create this group. Check your connection and try again.");
      setCreating(false);
    }
  };

  const content = (
    <GroupSpread name={name.trim()}>
      <h1 id="create-group-title">{onCancel ? "Create a new group" : "Create your first group"}</h1>
      <p className="group-intro">Name your club or association. You’ll add your files next.</p>
      <form onSubmit={add} aria-busy={creating} className="group-actions">
        <label className="grid gap-2 font-medium">
          Group name
          <input className="files-field" value={name} disabled={creating} required maxLength={80}
            onChange={(e) => setName(e.target.value)} placeholder="e.g. Riverside Sports Club" />
        </label>
        {error && <p className="text-sm text-brick" role="alert">{error}</p>}
        <Button kind="primary" type="submit" disabled={creating || !name.trim()}>
          {creating ? "Creating…" : <>Create group <Arrow /></>}
        </Button>
        {onCancel && <Button type="button" kind="ghost" disabled={creating} onClick={onCancel}>Cancel</Button>}
      </form>
      {!onCancel && <PrivateNote />}
    </GroupSpread>
  );

  if (!onCancel) return content;
  return (
    <dialog className="group-dialog" aria-labelledby="create-group-title" ref={openGroupDialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!creating) onCancel();
      }}>
      {content}
    </dialog>
  );
}

function GroupLibrary({ orgs }: { orgs: Org[] }) {
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<Org["_id"] | null>(null);
  if (!orgs.length) return <CreateGroup onCreated={setCreated} />;

  return (
    <div className="workspace-frame group-library">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">Your groups</h1>
        <Button aria-haspopup="dialog" onClick={() => setAdding(true)}><Plus /> New group</Button>
      </header>
      <div className="grid gap-7">
        {orgs.slice().reverse().map((org) => (
          <Group key={org._id} org={org} created={created === org._id} onlyGroup={orgs.length === 1} />
        ))}
      </div>
      {adding && (
        <CreateGroup onCreated={(id) => { setCreated(id); setAdding(false); }} onCancel={() => setAdding(false)} />
      )}
    </div>
  );
}

function Plus() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function Group({ org, created, onlyGroup }: { org: Org; created: boolean; onlyGroup: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const hasBatches = org.batches.length > 0;
  const starting = onlyGroup && !hasBatches;
  useEffect(() => {
    if (created) heading.current?.focus();
  }, [created]);

  const newBatch = <Button kind="primary" onClick={() => go(`/new/${org._id}`)}><Plus /> New batch</Button>;
  return (
    <section className={`surface group-record${starting ? " group-start" : ""}`} aria-labelledby={`group-${org._id}`}>
      <header className="group-record-head">
        <img src={folder} width="840" height="740" alt="" />
        <div className="min-w-0">
          {hasBatches ? <p className="kicker">{plural(org.batches.length, "batch", "batches")}</p>
            : created && <p className="kicker" role="status">Group created</p>}
          <h2 id={`group-${org._id}`} tabIndex={-1} ref={heading}>{org.name}</h2>
        </div>
        {!hasBatches && !starting && (
          <p className="group-hint">Start with your member list and bank export in CSV format.</p>
        )}
        {!starting && newBatch}
      </header>
      {starting && (
        <div className="first-batch">
          <div>
            <h3>Start your first batch</h3>
            <p>Add two CSV files for the same dues period.</p>
          </div>
          {newBatch}
          <dl>
            <div><dt>Member list</dt><dd>Names and amounts due</dd></div>
            <div><dt>Bank export</dt><dd>Transfer dates and amounts received</dd></div>
          </dl>
        </div>
      )}
      {hasBatches && (
        <>
          <div className="perforation" aria-hidden="true" />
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
                  <span className="ml-auto text-action"><Arrow /></span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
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
