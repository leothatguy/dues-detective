import { useMemo, useRef, useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { money, plural } from "../../lib/format";
import { Button, ButtonRow } from "../ui";
import { ConfirmationNote } from "./ConfirmationNote";
import { MatchOutcome } from "./MatchReview";
import { useBoard, type TransferRow } from "./context";
import "./Registers.css";

/** A manual match can include several members, even across different searches. */
export function MemberPicker({ onPick, onCancel, transfer }: { onPick: (ids: Id<"members">[], note?: string) => void; onCancel: () => void; transfer: TransferRow }) {
  const { amount } = transfer;
  const { data, member, busy } = useBoard();
  const [text, setText] = useState("");
  const [note, setNote] = useState<string>();
  const [chosen, setChosen] = useState<Id<"members">[]>([]);
  const search = useRef<HTMLInputElement>(null);
  const found = useMemo(() => {
    const needle = text.trim().toLowerCase();
    return data.members.filter((m) => !needle || `${m.name} ${m.code} ${m.household}`.toLowerCase().includes(needle));
  }, [data.members, text]);
  const total = chosen.reduce((sum, id) => sum + (member.get(id)?.due ?? 0), 0);
  const toggle = (id: Id<"members">) => {
    setNote(undefined);
    setChosen((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  };

  return (
    <fieldset disabled={busy} className="records-picker mt-4 min-w-0 rounded-xl border border-rule-strong bg-sheet p-3 text-sm text-ink [overflow-wrap:anywhere] sm:p-4">
      <legend className="px-1 font-semibold">Choose from the member list</legend>
      <p className="mb-2 text-soft">The bank export shows {money(amount)} received. Check the payer’s receipt before assigning it.</p>
      <input autoFocus ref={search} type="search" value={text} onChange={(e) => setText(e.target.value)}
        aria-label="Search members by name, code or household" placeholder="Search members" className="records-field w-full" />
      <ul className="my-2 max-h-52 overflow-auto overscroll-contain" aria-label="Matching members">
        {found.map((m) => {
          const selected = chosen.includes(m._id);
          return (
            <li key={m._id}>
              <label className={`records-choice ${selected ? "bg-tint" : "hover:bg-paper"}`}>
                <input type="checkbox" checked={selected} onChange={() => toggle(m._id)} className="size-4" />
                <span>
                  <span className="block font-medium">{m.name}</span>
                  <span className="text-xs text-soft"><span className="num">{m.code}</span>{m.household && ` · ${m.household}`}</span>
                </span>
                <span className="num text-right">{money(m.due)}</span>
              </label>
            </li>
          );
        })}
        {!found.length && <li className="py-4 text-soft">No members match this search.</li>}
      </ul>
      <div className="perforation" aria-hidden="true" />
      {!!chosen.length && (
        <div className="mt-2 flex flex-wrap gap-1">
          {chosen.map((id) => (
            <Button key={id} size="sm" aria-label={`Remove ${member.get(id)?.name}`} onClick={() => { toggle(id); search.current?.focus(); }}>
              {member.get(id)?.name}<span aria-hidden="true">×</span>
            </Button>
          ))}
        </div>
      )}
      <div aria-live="polite" className="my-3">
        <p className="flex flex-wrap justify-between gap-1">
          <span>{plural(chosen.length, "member")} selected</span>
          <span className="num">{money(total)} due · {money(amount)} received</span>
        </p>
        {!!chosen.length && total !== amount && (
          <p className="mt-1 text-amber">
            The transfer is {money(Math.abs(amount - total))} {amount > total ? "more" : "less"} than the selected dues. {amount > total ? "Check who else it covers." : "Check the difference before confirming."}
          </p>
        )}
        {!!chosen.length && total >= amount && (
          <div className="mt-3">
            <p className="kicker mb-1">If you confirm</p>
            <MatchOutcome transfer={transfer} choice={{ memberIds: chosen, part: total > amount }} />
          </div>
        )}
      </div>
      {!!chosen.length && <ConfirmationNote value={note} onChange={setNote} />}
      <ButtonRow className="mt-2">
        <Button kind="primary" size="sm" disabled={!chosen.length || total < amount || busy} onClick={() => onPick(chosen, note)}>{busy ? "Saving…" : "Confirm match"}</Button>
        <Button kind="ghost" size="sm" onClick={onCancel}>Cancel</Button>
      </ButtonRow>
    </fieldset>
  );
}
