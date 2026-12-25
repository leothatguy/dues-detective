import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import folder from "../assets/group-folder.webp";
import { GroupDashboard } from "../components/GroupDashboard";
import { GroupsPending } from "../components/GroupsPending";
import { Button, ButtonRow, OpenSheetButton, Chip } from "../components/ui";
import { plural } from "../lib/format";
import { go } from "../lib/router";
import { sheetSetupError, type SheetAction, type SheetError } from "../lib/sheetSetup";
import { useSession } from "../lib/useSession";
import "./Files.css";
import "./Groups.css";

type GroupList = FunctionReturnType<typeof api.orgs.mine>;
type Org = NonNullable<GroupList>[number];

export function Groups({ orgs }: { orgs: GroupList | undefined }) {
  const session = useSession();

  if (session.loading || (session.signedIn && orgs === undefined)) {
    return <GroupsPending />;
  }
  if (!session.signedIn) return <SignIn />;
  // An anonymous query result can briefly precede the authenticated update.
  if (!orgs) return <GroupsPending key="confirm" fallback={<SignIn />} />;
  return <GroupLibrary orgs={orgs} />;
}

function SignIn() {
  const session = useSession();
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
  const [dashboard, setDashboard] = useState(false);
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
          <p className="group-hint">Start with your member list. Record payments now or later.</p>
        )}
        {!starting && (
          <div className="group-head-actions">
            {hasBatches && (
              <Button aria-expanded={dashboard} onClick={() => setDashboard(!dashboard)}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M2 14V9m6 5V2m6 12V6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
                Dashboard
              </Button>
            )}
            {newBatch}
          </div>
        )}
      </header>
      {starting && (
        <div className="first-batch">
          <div>
            <h3>Start your first batch</h3>
            <p>Upload a member list and add payments as they arrive.</p>
          </div>
          {newBatch}
          <dl>
            <div><dt>Member list</dt><dd>Names and amounts due</dd></div>
            <div><dt>Bank export (optional)</dt><dd>Transfer dates and amounts received</dd></div>
          </dl>
        </div>
      )}
      {hasBatches && (
        <>
          <div className="perforation" aria-hidden="true" />
          {dashboard ? <GroupDashboard orgId={org._id} batches={org.batches} /> : (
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
          )}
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
  const create = useAction(api.sheets.create);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<SheetError>();
  const [signInUrl, setSignInUrl] = useState("");
  const [expanded, setExpanded] = useState(!!org.sheetConnected && !org.sheetId);
  const [showLink, setShowLink] = useState(false);
  const [pending, setPending] = useState<SheetAction | null>(null);
  const orgId = org._id;

  const run = async (action: SheetAction) => {
    if (pending) return;
    setExpanded(true);
    setPending(action);
    setNote("");
    setError(undefined);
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
        if (ok) setSignInUrl("");
        else setError({ message: "Google is not connected yet. Finish signing in, then check again." });
      } else {
        if (action === "create") await create({ orgId });
        else await setSheet({ orgId, sheetUrl: link.trim() });
        setShowLink(false);
        setLink("");
        setNote(action === "create" ? "Sheet created and linked." : "Sheet linked.");
      }
    } catch (e) {
      setError(sheetSetupError(action, e));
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
          {org.sheetId ? "Google Sheets settings" : org.sheetConnected ? "Set up Google Sheets" : "Google Sheets (optional)"}
        </button>
        {org.sheetConnected ? <Chip tone="pine">{org.sheetId ? "Sheet linked" : "Google connected"}</Chip> : (
          <Button size="sm" disabled={!!pending} onClick={() => void run("connect")}>
            {pending === "connect" ? "Connecting…" : "Connect Google"}
          </Button>
        )}
      </div>
      {expanded && (
        <div className="mt-2">
          {!org.sheetConnected ? (
            <>
              <p className="text-soft">Connect Google through Composio to create a spreadsheet or use one you already own. Each report gets its own tab.</p>
              {signInUrl && (
                <p className="mt-2">No new tab? <a href={signInUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-action underline underline-offset-2">Open the Google sign-in page</a>.</p>
              )}
              <Button size="sm" className="mt-2" disabled={!!pending} onClick={() => void run("confirm")}>
                {pending === "confirm" ? "Checking…" : "I have connected"}
              </Button>
            </>
          ) : showLink ? (
            <form onSubmit={(e) => { e.preventDefault(); if (link.trim()) void run("save"); }}>
              <label className="block font-medium">
                Google Sheet link
                <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste the link to your Google Sheet"
                  className="files-field mt-2 block w-full" disabled={!!pending} />
              </label>
              <p className="mt-2 text-soft">Choose a sheet you can edit. Anyone who can view it will see future reports.</p>
              <ButtonRow className="mt-3">
                <Button kind="primary" size="sm" type="submit" disabled={!!pending || !link.trim()}>{pending === "save" ? "Saving…" : "Save"}</Button>
                <Button type="button" size="sm" disabled={!!pending} onClick={() => {
                  setLink("");
                  setShowLink(false);
                  setError(undefined);
                }}>Cancel</Button>
              </ButtonRow>
            </form>
          ) : (
            <>
              <p className="text-soft">
                {org.sheetId
                  ? "Each new report goes into its own tab in this spreadsheet."
                  : <>Create “<bdi className="font-medium text-ink">{org.name}</bdi>” in your Google Drive. Each new report gets its own tab.</>}
              </p>
              <ButtonRow className="mt-3">
                {org.sheetId ? (
                  <OpenSheetButton href={`https://docs.google.com/spreadsheets/d/${org.sheetId}/edit`} />
                ) : (
                  <Button kind="primary" size="sm" disabled={!!pending} onClick={() => void run("create")}>
                    {pending === "create" ? "Creating sheet…" : "Create a sheet for me"}
                  </Button>
                )}
                <Button size="sm" disabled={!!pending} onClick={() => {
                  setShowLink(true);
                  setError(undefined);
                  setNote("");
                }}>
                  {org.sheetId ? "Change sheet" : "Use an existing sheet"}
                </Button>
              </ButtonRow>
            </>
          )}
          {error && <p className="mt-2 text-brick" role="alert">{error.message}</p>}
          {error?.checkConnection && org.sheetConnected && !org.sheetId && !showLink && (
            <Button size="sm" className="mt-2" disabled={!!pending} onClick={() => void run("confirm")}>Check Google connection</Button>
          )}
          {note && <p className="mt-2 text-pine" role="status">{note}</p>}
        </div>
      )}
    </div>
  );
}
