import { useMemo, useState } from "react";
import { money } from "../../lib/format";
import { MEMBER } from "../../lib/labels";
import { Chip, Pills } from "../ui";
import { useBoard } from "./context";

type Filter = "all" | "undecided" | "unpaid" | "paid";

export function Members() {
  const { data } = useBoard();
  const [filter, setFilter] = useState<Filter>("all");
  const bucket = (label: string | undefined): Filter => (label === "paid" || label === "partPaid" ? "paid" : label === "unpaid" ? "unpaid" : "undecided");
  const counts = useMemo(() => {
    const c = { all: data.members.length, undecided: 0, unpaid: 0, paid: 0 };
    for (const m of data.members) c[bucket(m.mark?.label)]++;
    return c;
  }, [data.members]);
  const rows = data.members.filter((m) => filter === "all" || bucket(m.mark?.label) === filter);

  return (
    <div>
      <div className="px-1 py-4">
        <Pills value={filter} onChange={setFilter} items={[
          { id: "all", label: "All", count: counts.all }, { id: "undecided", label: "Undecided", count: counts.undecided },
          { id: "unpaid", label: "Not paid", count: counts.unpaid }, { id: "paid", label: "Paid", count: counts.paid },
        ]} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-rule-strong text-left text-xs uppercase tracking-wider text-faint">
              <th className="w-14 py-2 pl-1 font-medium sm:w-16">Code</th>
              <th className="py-2 font-medium">Member</th>
              <th className="w-20 py-2 pr-1 text-right font-medium sm:pr-4">Due</th>
              <th className="hidden py-2 font-medium sm:table-cell">Status</th>
              <th className="hidden py-2 font-medium sm:table-cell">Why</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m._id} className="border-b border-rule align-top">
                <td className="num py-2.5 pl-1 text-xs text-faint">{m.code}</td>
                <td className="py-2.5 pr-3">
                  {m.name}
                  <span className="block text-xs text-faint">{m.household}</span>
                  {/* On a phone the status and the reason fold in under the name. */}
                  <span className="mt-1.5 block sm:hidden">
                    {m.mark && <Chip tone={MEMBER[m.mark.label].tone}>{MEMBER[m.mark.label].text}</Chip>}
                    <span className="mt-1 block text-[13px] text-soft">{m.mark?.why}</span>
                  </span>
                </td>
                <td className="num py-2.5 pr-1 text-right sm:pr-4">{money(m.due)}</td>
                <td className="hidden py-2.5 pr-3 sm:table-cell">{m.mark && <Chip tone={MEMBER[m.mark.label].tone}>{MEMBER[m.mark.label].text}</Chip>}</td>
                <td className="hidden max-w-md py-2.5 pr-1 text-soft sm:table-cell">{m.mark?.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
