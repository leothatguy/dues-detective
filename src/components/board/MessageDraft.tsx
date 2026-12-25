import { useId, useRef, useState, type ReactNode } from "react";
import { Button, ButtonRow } from "../ui";

type DraftProps = { title: string; message: string; onClose: () => void; extra?: (text: string) => ReactNode };

/** A draft stays in this view until the treasurer explicitly copies or shares it. */
export function MessageDraft({ title, message, onClose, extra }: DraftProps) {
  const heading = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(message);
  const [status, setStatus] = useState("");
  const empty = !text.trim();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      if (field.current?.value === text) setStatus("Message copied.");
    } catch {
      field.current?.select();
      setStatus("Copy the selected text using your device’s copy command.");
    }
  };

  return (
    <section aria-labelledby={heading} className="col-span-full mt-3 min-w-0 rounded-xl border border-rule bg-sheet p-3 text-sm sm:p-4"
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id={heading} className="text-base font-semibold tracking-tight">{title}</h3>
        <Button type="button" kind="ghost" size="sm" onClick={onClose}>Close</Button>
      </div>
      <textarea ref={field} aria-label="Message draft" autoFocus rows={4} value={text}
        className="my-2 block w-full resize-y rounded-lg border border-rule-strong bg-white px-3 py-2 text-base leading-relaxed"
        onChange={(e) => { setText(e.target.value); setStatus(""); }} />
      <p className="text-soft">Edit before sharing. In WhatsApp, choose the recipient and press Send yourself.</p>
      <ButtonRow className="mt-3">
        <Button size="sm" type="button" kind="primary" disabled={empty} onClick={() => void copy()}>Copy message</Button>
        {empty ? <Button size="sm" disabled>Open WhatsApp</Button> : (
          <Button size="sm" href={`https://wa.me/?${new URLSearchParams({ text })}`} target="_blank" rel="noreferrer">
            Open WhatsApp <span aria-hidden="true">↗</span>
          </Button>
        )}
      </ButtonRow>
      <p role="status" className="mt-2 font-medium text-action empty:hidden">{status}</p>
      {extra?.(text)}
    </section>
  );
}
