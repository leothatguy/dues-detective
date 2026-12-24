import { useMemo, useRef, useState } from "react";
import { money, plural } from "../../lib/format";
import { collections } from "../../../shared/collections";
import { reminderMessage } from "../../lib/reminders";
import { Button } from "../ui";
import { MessageDraft } from "./MessageDraft";
import { MEMBER } from "../../lib/labels";
import { Pills } from "./Controls";
import { type MemberRow, useBoard } from "./context";
import "./Registers.css";

const filters = { all: "All", undecided: "Undecided", unpaid: "Not paid", partPaid: "Part paid", paid: "Paid", remind: "Reminders" };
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

  const { balances, allowReminders } = useMemo(() => collections(data), [data]);
  const { rows, counts } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = data.members.filter((m) => !needle || `${m.name} ${m.code} ${m.household}`.toLowerCase().includes(needle));
    const counts = { all: matches.length, undecided: 0, unpaid: 0, paid: 0, partPaid: 0, remind: 0 };
    const eligible = (m: MemberRow) => allowReminders && (balances.get(m._id) ?? 0) > 0;
    for (const m of matches) {
      counts[status(m)]++;
      if (eligible(m)) counts.remind++;
    }
    const rows = matches.filter((m) => filter === "remind" ? eligible(m) : filter === "all" || status(m) === filter);
    if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "due") rows.sort((a, b) => b.due - a.due);
    return { rows, counts };
  }, [data.members, query, filter, sort, allowReminders, balances]);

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
      {filter === "remind" && (
        <p className="mt-3 text-sm text-soft">
          {allowReminders ? "Only members with a clear balance appear here. Review each draft before sharing."
            : "Reminders are paused until this batch has a complete, consistent check."}
        </p>
      )}
      <p role="status" className={rows.length ? "sr-only" : "py-8 text-sm text-soft"}>
        {rows.length ? plural(rows.length, "member") : "No members match. Try another search or filter."}
      </p>
      {rows.length > 0 && (
        <ul className="records-lines">
          {rows.map((m) => {
            const balance = balances.get(m._id);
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
                {allowReminders && balance !== undefined && balance > 0 && (
                  <Reminder key={`${data.batch.version}-${balance}`} member={m} balance={balance} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Reminder({ member, balance }: { member: MemberRow; balance: number }) {
  const { data, busy } = useBoard();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={trigger} className="col-span-full flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-brick"><span className="num">{money(balance)}</span> outstanding</span>
        <Button size="sm" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}>Draft reminder</Button>
      </div>
      {open && !busy && (
        <MessageDraft title={`Reminder for ${member.name}`}
          message={reminderMessage(data.orgName, data.batch.period, member.name, member.due, balance)}
          onClose={() => { setOpen(false); trigger.current?.querySelector("button")?.focus(); }} />
      )}
    </>
  );
}
