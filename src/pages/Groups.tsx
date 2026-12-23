import { useAction, useMutation, useQuery } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { Button, Chip } from "../components/ui";
import { plural } from "../lib/format";
import { go } from "../lib/router";
import { useSession } from "../lib/useSession";
import "./Files.css";

export function Groups() {
  const session = useSession();
  const orgs = useQuery(api.orgs.mine, session.signedIn ? {} : "skip");

  if (!session.enabled) {
    return <Welcome title="Sign-in is unavailable" body="This build supports the fictional demo. Your own files require a signed-in account." />;
  }
  if (session.loading || (session.signedIn && orgs === undefined)) {
    return <Welcome loading title={session.loading ? "Checking your sign-in…" : "Loading your groups…"} />;
  }
  if (!session.signedIn || !orgs) {
    return (
      <Welcome title="Sign in to use your own files" body="Match your member list to a bank export. Only you can open the batches you create.">
        <Button kind="primary" onClick={session.signIn}>Sign in</Button>
      </Welcome>
    );
  }
  if (!orgs.length) {
    return (
      <Welcome title="Your groups" body="Start with the name of your club, cooperative or association. You can add your first batch of dues next.">
        <CreateGroup />
      </Welcome>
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

function Welcome({ title, body, loading, children }: { title: string; body?: string; loading?: boolean; children?: ReactNode }) {
  return (
    <div className="workspace-frame">
      <div className="grid items-center gap-6 py-4 md:grid-cols-2 md:gap-12 md:py-12">
        <div className="min-w-0" aria-live="polite">
          <h1 className="page-title">{title}</h1>
          {body && <p className="mt-4 max-w-md text-lg text-soft">{body}</p>}
          {!loading && (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {children}
              <Button kind={children ? "ghost" : "primary"} onClick={() => go("/demo")}>Try the demo batch</Button>
            </div>
          )}
        </div>
        <FilePair />
      </div>
    </div>
  );
}

/** The two perforated sheets a treasurer brings to a batch. */
function FilePair() {
  return (
    <svg className="mx-auto w-full max-w-[32rem]" viewBox="0 0 500 392" aria-hidden="true">
      {["MEMBER LIST", "BANK EXPORT"].map((label, i) => (
        <g key={label} transform={i ? "translate(246 50) rotate(10 105 150)" : "translate(50 45) rotate(-11 105 150)"}
          fill={i ? "white" : "var(--color-night)"}>
          <path d="M3 10h173l36 36v264H3z" fill="#0c1228" opacity=".09" />
          <path d="M0 0h174l36 36v264H0z" fill={i ? "var(--color-cobalt)" : "white"} />
          <path d="M174 0v36h36z" fill="var(--color-ice)" />
          <path d="M174 36l36 25V36z" fill="var(--color-night)" opacity=".13" />
          {Array.from({ length: 16 }, (_, j) => (
            <circle key={j} cx="12" cy={15 + j * 18} r="3.8" fill="var(--color-mist)" />
          ))}
          <path d="M24 0v300M24 75h186M24 249h186" stroke="currentColor" className={i ? "text-ice" : "text-rule-strong"} />
          <text x="36" y="53" fontSize="17" fontWeight="500" fontFamily="var(--font-mono)">{label}</text>
          {Array.from({ length: 6 }, (_, j) => (
            <g key={j} transform={`translate(37 ${90 + 27 * j})`}>
              <rect width={i ? 33 : 57 + (j % 3) * 10} height="6" rx="1" opacity=".7" />
              {i && <rect x="44" width={30 + (j % 3) * 8} height="6" rx="1" opacity=".4" />}
              <rect x={j % 2 ? 127 : 118} width={j % 2 ? 30 : 39} height="6" rx="1" />
              <path d="M0 16h157" stroke={i ? "white" : "#0c1228"} opacity=".17" />
            </g>
          ))}
          {Array.from({ length: 25 }, (_, j) => (
            <rect key={j} x={38 + j * 3} y="263" width={j % 3 === 0 ? 2 : 1} height="22" />
          ))}
          <path d="M164 260h12l6 6h-12v12l-6 6zm0 24h15c17 0 17-24 0-24l6 6c5 4 3 12-6 12h-9zm9-16h6a3.8 3.8 0 1 1 0 8h-6z" />
        </g>
      ))}
    </svg>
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

type Org = NonNullable<ReturnType<typeof useQuery<typeof api.orgs.mine>>>[number];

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
