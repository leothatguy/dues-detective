import { useEffect, useRef, useState } from "react";
import type { PeriodView } from "../../lib/periodRoute";
import { Button } from "../ui";
import { useBoard } from "./context";

export function PeriodTools({ open, remove, addBank }: {
  open: (view: PeriodView) => void; remove?: () => void; addBank?: () => void;
}) {
  const { data, busy } = useBoard();
  const [shown, setShown] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setShown(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [shown]);

  const close = () => {
    setShown(false);
    root.current?.querySelector("button")?.focus({ preventScroll: true });
  };
  const compare = data.transfers.some(({ mark }) => mark?.ledgerA != null && mark.ledgerB != null && mark.ledgerA !== mark.ledgerB);
  return (
    <div className="period-tools" ref={root} onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
      <Button size="sm" aria-label="More options" title="More options" aria-expanded={shown}
        aria-controls={shown ? "period-options" : undefined} onClick={() => setShown(!shown)}>
        <svg width="20" height="18" viewBox="0 0 20 18" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="9" r="1.6" /><circle cx="10" cy="9" r="1.6" /><circle cx="17" cy="9" r="1.6" />
        </svg>
      </Button>
      {shown && (
        <div className="period-options" id="period-options">
          {addBank && <button disabled={busy} onClick={() => { close(); addBank(); }}>Add a bank file</button>}
          <button onClick={() => { close(); open("activity"); }}>Activity &amp; undo</button>
          {compare && <button onClick={() => { close(); open("ledgers"); }}>Compare outcomes</button>}
          {remove && <button className="text-brick" disabled={busy} onClick={() => { close(); remove(); }}>Delete period</button>}
        </div>
      )}
    </div>
  );
}
