import { useMutation, useQuery } from "convex/react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import { cleanReply, parseLink, REPLY_LIMIT } from "../../shared/payerLink";
import { Button, Mark } from "../components/ui";
import { useExpiry } from "../lib/useExpiry";

export default function Reply() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    document.title = "Dues Detective | Reply to a treasurer";
    const change = () => setHash(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return (
    <main className="mx-auto max-w-xl px-4 py-8 sm:py-16">
      <div className="mb-6 flex items-center gap-2 text-lg font-bold tracking-tight"><Mark /> Dues Detective</div>
      <article className="overflow-hidden rounded-2xl bg-sheet shadow-sm ring-1 ring-rule">
        <header className="bg-cobalt px-5 py-5 text-white sm:px-8">
          <p className="font-mono text-xs font-medium uppercase tracking-wider">Private reply</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Whose dues did you pay?</h1>
        </header>
        <div className="perforation -mt-0.5 text-white" />
        <div className="p-5 sm:p-8"><Form key={hash} hash={hash} /></div>
      </article>
      <p className="mt-4 text-sm text-soft">No sign-in or payment is required. If you don’t recognize this request, close the page.</p>
    </main>
  );
}

function Form({ hash }: { hash: string }) {
  const link = parseLink(hash);
  const status = useQuery(api.transferRequests.availability, link ?? "skip");
  const respond = useMutation(api.transferRequests.respond);
  const expired = useExpiry(status?.expiresAt);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<"ready" | "sending" | "sent" | "closed">("ready");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!link || !status || expired || state !== "ready" || !cleanReply(text)) return;
    setError("");
    setState("sending");
    try {
      const result = await respond({ ...link, message: text });
      if (result === "saved") {
        if (location.hash === hash) history.replaceState(null, "", location.pathname);
        setText("");
        setState("sent");
      } else if (result === "closed") {
        setState("closed");
      } else {
        setError(result === "busy" ? "Please wait a minute, then try again." : "Check your reply and try again.");
        setState("ready");
      }
    } catch {
      setError("We couldn’t confirm delivery. Check your connection and try again.");
      setState("ready");
    }
  };

  if (state === "sent") return (
    <div role="status">
      <h2 className="text-xl font-semibold tracking-tight text-pine">Reply received</h2>
      <p className="mt-2 text-soft">The treasurer will review it before updating the records. You can close this tab.</p>
    </div>
  );
  if (state === "sending") return <p role="status">Sending your reply…</p>;
  if (!link || status === null || expired || state === "closed") return (
    <div role="status">
      <h2 className="text-xl font-semibold tracking-tight">This link is closed</h2>
      <p className="mt-2 text-soft">The link may be incomplete, expired or already used. Contact the treasurer directly if you need to clarify anything.</p>
    </div>
  );
  if (!status) return <p role="status">Checking the link…</p>;
  return (
    <form onSubmit={(event) => void submit(event)}>
      {status.demo && <p className="mb-4 rounded-lg bg-tint p-3 text-sm text-action">Demo request. Use fictional names only.</p>}
      <label className="font-semibold" htmlFor="reply">Your reply to the treasurer</label>
      <p id="reply-help" className="mt-1 text-sm text-soft">Name the members covered by the payment in the treasurer’s message. If you paid for something else, say what it was.</p>
      <textarea id="reply" aria-describedby="reply-help privacy" rows={4} value={text} maxLength={REPLY_LIMIT}
        className="mt-4 block w-full resize-y rounded-xl border border-rule-strong p-3 text-base"
        placeholder="I paid for…" onChange={(e) => setText(e.target.value)} />
      <div className="mt-2 flex items-start justify-between gap-4 text-xs text-soft">
        <p id="privacy">Leave out account numbers, passwords and contact details.</p>
        <span className="num">{text.length}/{REPLY_LIMIT}</span>
      </div>
      <p className="mt-5 text-sm">Check your answer. The link closes after one reply.</p>
      <Button type="submit" kind="primary" className="mt-3 w-full" disabled={!cleanReply(text)}>Send reply</Button>
      {error && <p role="alert" className="mt-3 text-sm text-brick">{error}</p>}
    </form>
  );
}
