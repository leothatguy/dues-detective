import { money, plural, shortDate } from "../../lib/format";
import { STATUS } from "../../lib/labels";
import { useBoard, who } from "./context";

/** Two valid ways to match the same transfers, side by side, and the members they disagree on. */
export function Ledgers() {
  const ctx = useBoard();
  const { data } = ctx;
  const rows = data.transfers.filter((t) => t.mark && t.mark.ledgerA !== undefined && t.mark.ledgerB !== undefined && t.mark.ledgerA !== t.mark.ledgerB);
  const moved = data.members.filter((m) => m.mark && m.mark.ledgerA !== m.mark.ledgerB);

  if (!rows.length) {
    return (
      <div className="px-1 py-10 text-center">
        <h3 className="font-display text-xl">Only one valid ledger is left.</h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-soft">Every transfer now goes to the same member in every valid matching, so there is nothing to compare.</p>
      </div>
    );
  }

  const side = (which: "A" | "B") => (
    <div className={`rounded-2xl border p-4 ${which === "A" ? "border-pine/25 bg-pine-soft/40" : "border-plum/25 bg-plum-soft/40"}`}>
      <h3 className={`font-display text-lg ${which === "A" ? "text-pine" : "text-plum"}`}>Ledger {which}</h3>
      <ul className="mt-3 space-y-2.5">
        {rows.map((t) => {
          const o = t.mark!.options[which === "A" ? t.mark!.ledgerA! : t.mark!.ledgerB!];
          return (
            <li key={t._id} className="rounded-xl border border-rule bg-sheet px-3 py-2.5 text-sm">
              <span className="flex items-baseline justify-between gap-3 text-xs text-soft">
                <span><span className="num">{t.reference || "(blank)"}</span> · {shortDate(t.date)}</span>
                <span className="num text-ink">{money(t.amount)}</span>
              </span>
              <span className="mt-1 block font-medium">{o ? who(ctx, o.memberIds, o.part) : "Unknown"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div className="px-1 py-5">
      <p className="max-w-2xl text-sm leading-relaxed text-soft">
        Both of these match every transfer and break no rule. A tool that takes the first member who fits would silently pick one.
        {moved.length > 0 ? ` They disagree on ${plural(moved.length, "member")}.` : " The same people are paid in both, so the choice does not matter."}
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">{side("A")}{side("B")}</div>

      {moved.length > 0 && (
        <div className="mt-6">
          <h3 className="font-display text-lg">Who it changes</h3>
          <table className="mt-2 w-full max-w-2xl border-collapse text-sm">
            <thead>
              <tr className="border-b border-rule-strong text-left text-xs uppercase tracking-wider text-faint">
                <th className="py-2 font-medium">Member</th>
                <th className="py-2 font-medium text-pine">In Ledger A</th>
                <th className="py-2 font-medium text-plum">In Ledger B</th>
              </tr>
            </thead>
            <tbody>
              {moved.map((m) => (
                <tr key={m._id} className="border-b border-rule">
                  <td className="py-2.5">{m.name} <span className="num text-xs text-faint">{money(m.due)}</span></td>
                  <td className={`py-2.5 ${m.mark!.ledgerA === "unpaid" ? "text-brick" : "text-pine"}`}>{STATUS[m.mark!.ledgerA]}</td>
                  <td className={`py-2.5 ${m.mark!.ledgerB === "unpaid" ? "text-brick" : "text-plum"}`}>{STATUS[m.mark!.ledgerB]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
