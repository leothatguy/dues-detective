import { useMemo, useState } from "react";
import { households } from "../../lib/households";
import { money, plural } from "../../lib/format";
import { Button } from "../ui";
import type { Edit } from "./BatchUpdates";
import { Reminder } from "./Reminder";
import { MEMBER } from "../../lib/labels";
import { Pills } from "./Controls";
import { type MemberRow, useBoard } from "./context";
import "./Registers.css";

const filters = { all: "All", undecided: "Undecided", unpaid: "Not paid", partPaid: "Part paid", paid: "Paid", remind: "Reminders" };
type Filter = keyof typeof filters;

export function Members({ initialHousehold, owing, onPay }: {
  initialHousehold?: string; owing?: boolean; onPay?: (edit: Edit) => void;
} = {}) {
  const { data, busy, statement: { balances, allowReminders, labels, reviewIds } } = useBoard();
  const [filter, setFilter] = useState<Filter>(owing ? "remind" : "all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("file");
  const families = useMemo(() => households(data.members, balances), [data.members, balances]);
  const [household, setHousehold] = useState(() => families.find((g) => g.name === initialHousehold)?.key ?? "");
  const selected = families.find((family) => family.key === household);
  const scope = selected?.members ?? data.members;

  const { rows, counts, choices } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const found = (m: MemberRow) => !needle || `${m.name} ${m.code} ${m.household}`.toLowerCase().includes(needle);
    const matches = scope.filter(found);
    const choices = families.filter((family) => family === selected || family.members.some(found));
    const counts = { all: matches.length, undecided: 0, unpaid: 0, paid: 0, partPaid: 0, remind: 0 };
    const status = (m: MemberRow) => labels.get(m._id) ?? "undecided";
    const eligible = (m: MemberRow) => allowReminders && (balances.get(m._id) ?? 0) > 0;
    for (const m of matches) {
      counts[status(m)]++;
      if (eligible(m)) counts.remind++;
    }
    const rows = matches.filter((m) => filter === "remind" ? eligible(m) : filter === "all" || status(m) === filter);
    if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "due") rows.sort((a, b) => b.due - a.due);
    return { rows, counts, choices };
  }, [scope, families, selected, query, filter, sort, allowReminders, balances, labels]);

  return (
    <section className="records" aria-label="Member register">
      <div className="records-tools">
        <input type="search" className="records-field" aria-label="Search members by name, code or household"
          placeholder="Search name, code or household" value={query} onChange={(e) => setQuery(e.target.value)} />
        {families.length > 0 && (
          <select className="records-field" aria-label="Filter by household" value={selected?.key ?? ""}
            onChange={(event) => setHousehold(event.target.value)}>
            <option value="">All households</option>
            {choices.map((family) => <option key={family.key} value={family.key}>{family.name}</option>)}
          </select>
        )}
        <select className="records-field" aria-label="Sort members" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="file">List order</option>
          <option value="name">Name (A to Z)</option>
          <option value="due">Highest dues</option>
        </select>
      </div>
      {selected && (
        <section className="surface mb-4 p-4 text-sm" aria-label="Household summary" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <h3 className="text-base font-semibold">{selected.name}</h3>
            <p className="font-medium">{selected.paid} of {selected.members.length} paid</p>
          </div>
          {onPay && selected.outstanding > 0 && <Button kind="link" size="sm" className="mt-1" disabled={busy}
            onClick={() => onPay({ kind: "payment", household: selected.name })}>Record family payment</Button>}
          <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-2">
            <div><dt className="text-soft">{selected.reviewing ? "Confirmed collected" : "Collected"}</dt><dd className="num text-base">{money(selected.collected)}</dd></div>
            <div><dt className="text-soft">{selected.reviewing ? "Confirmed outstanding" : "Outstanding"}</dt><dd className="num text-base">{money(selected.outstanding)}</dd></div>
            {selected.reviewing > 0 && (
              <div className="text-amber"><dt>Dues under review</dt><dd className="num text-base">{money(selected.reviewing)}</dd></div>
            )}
          </dl>
          {selected.reviewing > 0 && (
            <p className="mt-2 text-xs text-soft">Dues under review stay separate until each person’s balance is clear.</p>
          )}
          {(filter !== "all" || query.trim()) && <p className="mt-2 text-xs text-soft">Totals include everyone in this household.</p>}
        </section>
      )}
      <Pills value={filter} onChange={setFilter} items={(Object.keys(filters) as Filter[]).map((id) => ({ id, label: filters[id], count: counts[id] }))} />
      {filter === "remind" && (
        <p className="mt-3 text-sm text-soft">
          {allowReminders ? "Only members with a clear balance appear here. Review each draft before sharing."
            : "Reminders are paused until all payments have been checked."}
        </p>
      )}
      <p role="status" className={rows.length ? "sr-only" : "py-8 text-sm text-soft"}>
        {rows.length ? plural(rows.length, "member") : "No members match. Try another search or filter."}
      </p>
      {rows.length > 0 && (
        <ul className="records-lines">
          {rows.map((m) => {
            const balance = balances.get(m._id);
            const held = labels.get(m._id) === "undecided" && m.mark?.label !== "depends" && m.mark?.label !== "conflict";
            const label = held ? { text: "Needs review", tone: "amber" } : m.mark && MEMBER[m.mark.label];
            return (
              <li key={m._id} className="records-member">
                <div>
                  <p className="font-semibold">{m.name}</p>
                  <p className="mt-0.5 text-[.8125rem] text-soft">
                    <span className="num">{m.code}</span>{m.household && ` · ${m.household}`}
                  </p>
                </div>
                <p className="text-right"><span className="num font-medium">{money(m.due)}</span> <span className="text-xs text-soft">dues</span>
                  {!!m.carried && <span className="block text-xs text-soft">incl. <span className="num">{money(m.carried)}</span> from <bdi>{data.batch.carriedFrom ?? "an earlier period"}</bdi></span>}</p>
                <div className="records-reason">
                  <span className="records-status" data-tone={label?.tone}>{label?.text ?? "Awaiting check"}</span>
                  {m.mark && (balance === undefined
                    ? <p className="mt-0.5 text-soft">{m.mark.why}</p>
                    : <details><summary className="w-fit py-1 text-action">Why?</summary><p className="text-soft">{m.mark.why}</p></details>)}
                  {reviewIds.has(m._id) && <p className="mt-1 text-amber">Check unmatched transfers before requesting payment.</p>}
                </div>
                {allowReminders && balance !== undefined && balance > 0 && (
                  <Reminder key={`${data.batch.version}-${balance}`} member={m} balance={balance}
                    onPay={onPay && (() => onPay({ kind: "payment", memberId: m._id }))} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
