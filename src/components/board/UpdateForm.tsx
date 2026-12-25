import { ConvexError } from "convex/values";
import { useState, type ReactNode } from "react";
import { Button, ButtonRow } from "../ui";
import { useBoard } from "./context";

export type SavedChange = { message: string; view: "review" | "members"; household?: string };
export type Changes = { version: number; close: () => void; saved: (change: SavedChange) => void };

/** Every change to an open period is saved against the version the form opened with. */
export function UpdateForm({ children, summary, label, save, disabled, close, version, saved }: Changes & {
  children: ReactNode; summary: ReactNode; label: string; save: () => Promise<SavedChange>; disabled: boolean;
}) {
  const { data, busy, withWrite } = useBoard();
  const [error, setError] = useState("");
  const changed = data.batch.version !== version;
  return (
    <form onInput={() => setError("")} onSubmit={(event) => {
      event.preventDefault();
      if (busy || disabled || changed) return;
      void withWrite(async () => {
        try { saved(await save()); }
        catch (e) {
          setError(e instanceof ConvexError && typeof e.data === "string" ? e.data
            : "Could not verify this update. Check the latest entries before trying again.");
        }
      });
    }}>
      <fieldset disabled={busy} className="min-w-0">
        {children}
        <div className="update-summary" aria-live="polite">
          {summary}
          <p className="mt-1 text-xs text-soft">We’ll recheck this period. Earlier reports stay as saved.</p>
        </div>
        {(changed || error) && <p role="alert" className="my-3 text-brick">{changed ? "This period changed. Close this form and check the latest entries first." : error}</p>}
        <ButtonRow className="mt-4">
          <Button kind="primary" type="submit" disabled={changed || disabled || busy}>{busy ? "Saving…" : label}</Button>
          <Button type="button" kind="ghost" onClick={close}>Cancel</Button>
        </ButtonRow>
      </fieldset>
    </form>
  );
}
