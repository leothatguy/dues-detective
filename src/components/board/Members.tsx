import { useMemo, useState } from "react";
import { money, plural } from "../../lib/format";
import { MEMBER } from "../../lib/labels";
import { Pills } from "./Controls";
import { type MemberRow, useBoard } from "./context";
import "./Registers.css";

const filters = { all: "All", undecided: "Undecided", unpaid: "Not paid", partPaid: "Part paid", paid: "Paid" };
type Filter = keyof typeof filters;

function status(member: MemberRow): Filter {
  const label = member.mark?.label;
  return !label || label === "depends" || label === "conflict" ? "undecided" : label;
}

export function Members() {
  const { data } = useBoard();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("file");

  const { rows, counts } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = data.members.filter((m) => !needle || `${m.name} ${m.code} ${m.household}`.toLowerCase().includes(needle));
    const counts = { all: matches.length, undecided: 0, unpaid: 0, paid: 0, partPaid: 0 };
    for (const m of matches) counts[status(m)]++;
    const rows = matches.filter((m) => filter === "all" || status(m) === filter);
    if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "due") rows.sort((a, b) => b.due - a.due);
    return { rows, counts };
  }, [data.members, query, filter, sort]);

  return (
    <section className="records" aria-label="Member register">
      <div className="records-tools">
        <input type="search" className="records-field" aria-label="Search members by name, code or household"
          placeholder="Search name, code or household" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="records-field" aria-label="Sort members" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="file">File order</option>
          <option value="name">Name (A to Z)</option>
          <option value="due">Highest dues</option>
        </select>
      </div>
      <Pills value={filter} onChange={setFilter} items={(Object.keys(filters) as Filter[]).map((id) => ({ id, label: filters[id], count: counts[id] }))} />
      <p role="status" className={rows.length ? "sr-only" : "py-8 text-sm text-soft"}>
        {rows.length ? plural(rows.length, "member") : "No members match. Try another search or filter."}
      </p>
      {rows.length > 0 && (
        <ul className="records-lines">
          {rows.map((m) => {
            const label = m.mark && MEMBER[m.mark.label];
            return (
              <li key={m._id} className="records-member">
                <div>
                  <p className="font-semibold">{m.name}</p>
                  <p className="mt-0.5 text-[.8125rem] text-soft">
                    <span className="num">{m.code}</span>{m.household && ` · ${m.household}`}
                  </p>
                </div>
                <p className="text-right"><span className="num font-medium">{money(m.due)}</span> <span className="text-xs text-soft">due</span></p>
                <div className="records-reason">
                  <span className="records-status" data-tone={label?.tone}>{label?.text ?? "Awaiting check"}</span>
                  {m.mark && <p className="mt-0.5 text-soft">{m.mark.why}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
