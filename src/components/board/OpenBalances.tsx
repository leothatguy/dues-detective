import { useState } from "react";
import { money, plural } from "../../lib/format";
import { Button } from "../ui";
import { useBoard, type MemberRow } from "./context";
import "./OpenBalances.css";

/** The full register also has history and reminder drafts. Here a treasurer
 * can record the first or next payment without losing the current period. */
export function OpenBalances({ onPay }: { onPay: (member: MemberRow) => void }) {
  const { data, statement: { balances, allowReminders }, busy } = useBoard();
  const [query, search] = useState("");
  if (!allowReminders) return null;
  const owing = data.members.filter((m) => (balances.get(m._id) ?? 0) > 0);
  if (!owing.length) return null;
  const needle = query.trim().toLowerCase();
  const shown = owing.filter((m) => !needle || [m.name, m.code, m.household].some((v) => v.toLowerCase().includes(needle)));
  return (
    <section className="open-balances surface" aria-labelledby="open-balances">
      <div className="open-heading">
        <h3 id="open-balances">Who still owes</h3>
        <span className="num">{plural(owing.length, "member")}</span>
      </div>
      {owing.length > 7 && <input type="search" aria-label="Find someone who owes dues" value={query}
        onChange={(event) => search(event.target.value)} placeholder="Name, family or member code" />}
      <ul>
        {shown.slice(0, 7).map((m) => (
          <li key={m._id}>
            <div className="min-w-0">
              <p className="font-semibold">{m.name}</p>
              <p className="text-xs text-soft">{m.code}{m.household && ` · ${m.household}`}</p>
            </div>
            <span className="num">{money(balances.get(m._id)!)}</span>
            <Button size="sm" aria-label={`Record payment for ${m.name}`} aria-haspopup="dialog"
              disabled={busy} onClick={() => onPay(m)}>Record</Button>
          </li>
        ))}
      </ul>
      {owing.length > 7 && <p role="status" className="my-2 text-xs text-soft">
        {shown.length > 7 ? `Showing 7 of ${shown.length}. Search or open Members to see the rest.`
          : shown.length ? plural(shown.length, "match", "matches") : "No balance found. Check the name or clear the search."}
      </p>}
    </section>
  );
}
