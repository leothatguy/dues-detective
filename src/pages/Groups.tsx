import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Button, Card, Chip } from "../components/ui";
import { go } from "../lib/router";
import { useSession } from "../lib/useSession";

/** A signed-in treasurer's groups and batches. */
export function Groups() {
  const session = useSession();
  const orgs = useQuery(api.orgs.mine, session.signedIn ? {} : "skip");
  const create = useMutation(api.orgs.create);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  if (!session.enabled) return <Plain title="Sign-in is not switched on in this build" body="The demo works without it." />;
  if (session.loading) return <Plain title="Checking your sign-in…" body="" />;
  if (!session.signedIn) {
    return <Plain title="Sign in to use your own files" body="Your batches are visible only to you." action={<Button kind="primary" onClick={session.signIn}>Sign in</Button>} />;
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    try { await create({ name, ownerName: session.name }); setName(""); }
    catch { setError("Could not create the group. Give it a name and try again."); }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-4xl">Your groups</h1>
      <p className="mt-2 text-soft">One group for each club, cooperative or association you keep the books for.</p>

      <div className="mt-8 space-y-5">
        {orgs?.map((org) => <Group key={org._id} org={org} />)}
        {orgs && !orgs.length && <p className="rounded-xl border border-dashed border-rule-strong p-6 text-center text-sm text-soft">No group yet. Create your first one below.</p>}
      </div>

      <Card className="mt-8 p-6">
        <h2 className="font-display text-xl">Create a group</h2>
        <form onSubmit={(e) => void add(e)} className="mt-3 flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name" maxLength={80}
            className="min-w-56 flex-1 rounded-lg border border-rule-strong bg-paper px-3 py-2 text-sm outline-none focus:border-pine" />
          <Button kind="primary" type="submit" disabled={!name.trim()}>Create</Button>
        </form>
        {error && <p className="mt-2 text-sm text-brick">{error}</p>}
      </Card>
    </div>
  );
}

type Org = NonNullable<ReturnType<typeof useQuery<typeof api.orgs.mine>>>[number];

function Group({ org }: { org: Org }) {
  const setSheet = useMutation(api.orgs.setSheet);
  const connect = useAction(api.sheets.connect);
  const confirm = useAction(api.sheets.confirm);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [signInUrl, setSignInUrl] = useState("");
  const orgId: Id<"orgs"> = org._id;
  const tell = (work: Promise<unknown>, ok: string) => work.then(() => setNote(ok)).catch((e: unknown) => setNote(e instanceof Error ? e.message.replace(/^.*ConvexError: /s, "").split("\n")[0] : "That did not work."));

  // The address arrives a few seconds after the click, and a browser may refuse
  // to open a tab that late. Keep it, so the page can show it as a link too.
  const start = () => connect({ orgId }).then((url) => {
    if (url.startsWith("https://")) setSignInUrl(url);
    window.open(url, "_blank", "noopener");
  });

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">{org.name}</h2>
        <Button kind="primary" size="sm" onClick={() => go(`/new/${org._id}`)}>New batch</Button>
      </div>
      <ul className="mt-4 divide-y divide-rule">
        {org.batches.map((b) => (
          <li key={b._id}>
            <a href={`/b/${b._id}`} onClick={(e) => { e.preventDefault(); go(`/b/${b._id}`); }} className="flex items-center justify-between gap-3 py-3 text-sm hover:text-pine">
              <span><span className="font-medium">{b.name}</span> <span className="text-faint">· {b.period}</span></span>
              {b.question ? <Chip tone="amber">Questions open</Chip> : <Chip tone="pine">Nothing to ask</Chip>}
            </a>
          </li>
        ))}
        {!org.batches.length && <li className="py-3 text-sm text-soft">No batch yet.</li>}
      </ul>

      <div className="mt-5 border-t border-rule pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-faint">Reports to Google Sheets (optional)</h3>
        <p className="mt-1 text-xs leading-5 text-soft">
          Each report can also be written as a new tab in a sheet you own. Sign-in with Google is handled by Composio; this site never sees your Google password.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {org.sheetConnected ? <Chip tone="pine">Google connected</Chip> : (
            <>
              <Button size="sm" onClick={() => void tell(start(), "Finish in the new tab, then press “I have connected”.")}>Connect Google</Button>
              <Button size="sm" kind="ghost" onClick={() => void tell(confirm({ orgId }).then((ok) => { if (!ok) throw new Error("Not connected yet."); }), "Connected.")}>I have connected</Button>
            </>
          )}
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={org.sheetId ? "Sheet linked. Paste a new link to change it" : "Paste the link to your Google Sheet"}
            className="min-w-56 flex-1 rounded-lg border border-rule-strong bg-paper px-3 py-1.5 text-xs outline-none focus:border-pine" />
          <Button size="sm" disabled={!link.trim()} onClick={() => void tell(setSheet({ orgId, sheetUrl: link }).then(() => setLink("")), "Sheet linked.")}>Save</Button>
        </div>
        {note && <p className="mt-2 text-xs text-soft">{note}</p>}
        {signInUrl && !org.sheetConnected && (
          <p className="mt-1 text-xs text-soft">
            No new tab? <a href={signInUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-pine underline underline-offset-2">Open the Google sign-in page</a>.
          </p>
        )}
      </div>
    </Card>
  );
}

function Plain({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-28 text-center">
      <h1 className="font-display text-3xl">{title}</h1>
      {body && <p className="mt-3 text-soft">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
