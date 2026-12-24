import { useId, useRef } from "react";
import { Button } from "../ui";
import { useBoard } from "./context";

const limit = 280;

export function ConfirmationNote({ value, onChange }: {
  value?: string; onChange: (note?: string) => void;
}) {
  const { busy } = useBoard();
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const remove = () => {
    onChange(undefined);
    requestAnimationFrame(() => container.current?.querySelector("button")?.focus());
  };
  return (
    <div ref={container} className={value === undefined ? "max-w-full" : "w-full py-2 text-sm"}>
      {value === undefined ? (
        <Button size="sm" kind="ghost" disabled={busy} onClick={() => onChange("")}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
            <path d="M9 2H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7M6 10l.5-2.5L12 2l2 2-5.5 5.5L6 10Z" />
          </svg>
          Add note
        </Button>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <label htmlFor={id} className="font-semibold">Confirmation note</label>
            <Button size="sm" kind="ghost" disabled={busy} onClick={remove}>Remove note</Button>
          </div>
          <textarea autoFocus id={id} rows={2} maxLength={limit} disabled={busy} value={value}
            className="records-field mt-1 block w-full resize-y text-sm"
            aria-describedby={id + "-help"} placeholder="How did you verify this payment?"
            onChange={(event) => onChange(event.target.value)} />
          <div id={id + "-help"} className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs text-soft">
            <span>Saved in Activity when you confirm.</span>
            <span className="num">{value.length}/{limit}</span>
          </div>
        </>
      )}
    </div>
  );
}
