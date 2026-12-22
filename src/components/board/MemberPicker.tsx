import { useMemo, useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { money } from "../../lib/format";
import { Button } from "../ui";
import { useBoard } from "./context";

/** Pick any member or members: for the cases where the reference points at nobody on the shortlist. */
export function MemberPicker({ onPick, onCancel, amount }: { onPick: (ids: Id<"members">[]) => void; onCancel: () => void; amount: number }) {
  const { data } = useBoard();
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<Id<"members">[]>([]);
  const found = useMemo(() => {
    const needle = text.trim().toLowerCase();
    return data.members
      .filter((m) => !needle || `${m.name} ${m.code} ${m.household}`.toLowerCase().includes(needle))
      .slice(0, 8);
  }, [data.members, text]);
  const total = chosen.reduce((sum, id) => sum + (data.members.find((m) => m._id === id)?.due ?? 0), 0);

  return (
    <div className="mt-4 rounded-xl border border-rule-strong bg-sheet p-4">
      <input
        autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name, code or household"
        className="w-full rounded-lg border border-rule-strong bg-paper px-3 py-2 text-sm outline-none focus:border-pine"
      />
      <ul className="mt-2 max-h-56 overflow-auto">
        {found.map((m) => {
          const on = chosen.includes(m._id);
          return (
            <li key={m._id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-paper">
                <input type="checkbox" checked={on} onChange={() => setChosen((c) => (on ? c.filter((x) => x !== m._id) : [...c, m._id]))} className="accent-pine" />
                <span className="flex-1">{m.name} <span className="text-faint">· {m.household || m.code}</span></span>
                <span className="num text-xs text-soft">{money(m.due)}</span>
              </label>
            </li>
          );
        })}
        {!found.length && <li className="px-2 py-3 text-sm text-soft">No member matches.</li>}
      </ul>
      <div className="mt-3 flex items-center gap-2">
        <Button kind="primary" size="sm" disabled={!chosen.length} onClick={() => onPick(chosen)}>Confirm</Button>
        <Button kind="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        {chosen.length > 0 && (
          <span className={`num text-xs ${total === amount ? "text-pine" : "text-amber"}`}>
            {money(total)} owed · transfer is {money(amount)}
          </span>
        )}
      </div>
    </div>
  );
}
