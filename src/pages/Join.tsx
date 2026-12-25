import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { parseLink } from "../../shared/payerLink";
import { Button, ButtonRow } from "../components/ui";
import { go } from "../lib/router";
import { useExpiry } from "../lib/useExpiry";
import { useSession } from "../lib/useSession";

const KEPT = "dues-detective:invitation";
const kept = () => {
  try { return sessionStorage.getItem(KEPT) ?? ""; } catch { return ""; }
};
const keep = (hash: string) => {
  try { if (hash) sessionStorage.setItem(KEPT, hash); else sessionStorage.removeItem(KEPT); } catch { /* The link itself still works in this tab. */ }
};

/** An invitation to share a group. Signing in leaves the site, and the part
 * of the link after # does not come back with it, so this tab keeps it. */
export default function Join() {
  const session = useSession();
  const [hash] = useState(() => (parseLink(location.hash) ? location.hash : kept()));
  const parsed = parseLink(hash);
  const link = parsed && { invite: parsed.request, key: parsed.key };
  const invitation = useQuery(api.team.invitation, link ?? "skip");
  const join = useMutation(api.team.join);
  const expired = useExpiry(invitation?.expiresAt);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const valid = !!parsed;
  useEffect(() => { if (valid) keep(hash); }, [valid, hash]);

  const accept = async () => {
    if (!link || joining) return;
    setJoining(true);
    setError("");
    try {
      await join({ ...link, name: session.name });
      keep("");
      go("/groups");
    } catch (e) {
      setError(e instanceof ConvexError && typeof e.data === "string" ? e.data : "Could not join the group. Check your connection and try again.");
      setJoining(false);
    }
  };

  let body;
  if (!link || invitation === null || expired) {
    body = (
      <div role="status">
        <h1 className="page-title">This invitation is closed</h1>
        <p className="mt-4 text-soft">The link may be incomplete, expired or already used. Ask the group’s owner for a new one.</p>
        <ButtonRow className="mt-7">
          <Button kind="primary" onClick={() => { keep(""); go(session.signedIn ? "/groups" : "/"); }}>{session.signedIn ? "My groups" : "Back home"}</Button>
        </ButtonRow>
      </div>
    );
  } else if (!invitation || session.loading) {
    body = <p role="status" className="text-soft">Checking the invitation…</p>;
  } else {
    body = (
      <>
        <p className="kicker">Invitation from <bdi>{invitation.from}</bdi></p>
        <h1 className="page-title mt-2">Help with the dues of <bdi>{invitation.group}</bdi></h1>
        <p className="mt-4 text-lg text-soft">
          You’ll be able to open its dues periods, record payments, answer questions about transfers and save reports. Your name goes on every decision you make.
        </p>
        <p className="mt-3 text-soft">The owner stays in charge of who is in the group, deleting a period and the Google Sheets connection.</p>
        <ButtonRow className="mt-7">
          {session.signedIn
            ? <Button kind="primary" disabled={joining} onClick={() => void accept()}>{joining ? "Joining…" : "Join this group"}</Button>
            : <Button kind="primary" disabled={!session.enabled} onClick={session.signIn}>Sign in to join</Button>}
          <Button kind="ghost" disabled={joining} onClick={() => { keep(""); go("/"); }}>Not now</Button>
        </ButtonRow>
        {!session.signedIn && (
          <p className="mt-3 text-sm text-soft">{session.enabled ? "No account yet? You can create one on the sign-in page. This link works once." : "Sign-in is unavailable in this build."}</p>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-brick">{error}</p>}
      </>
    );
  }
  return <div className="workspace-frame"><div className="mx-auto max-w-2xl py-10 sm:py-16">{body}</div></div>;
}
