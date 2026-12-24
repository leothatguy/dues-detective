import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { money, plural, shortDate } from "../../lib/format";
import { TRANSFER } from "../../lib/labels";
import { Button, ButtonRow } from "../ui";
import { Pills } from "./Controls";
import { openOptions, type TransferRow, useBoard, who } from "./context";
import { MemberPicker } from "./MemberPicker";
import "./Registers.css";

type Filter = "all" | keyof typeof TRANSFER;
const filters: Filter[] = ["all", "needsQuestion", "doesNotMatter", "fitsNoOne", "conflict", "notDues", "placed"];

export function Transfers({ initialFilter = "all" }: { initialFilter?: Filter }) {
  const ctx = useBoard();
  const transfers = ctx.data.transfers;
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("file");
  const [open, setOpen] = useState<Id<"transfers"> | null>(null);
  const settled = useJustChanged(transfers);
  const detailId = useId();
  const register = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  const { rows, counts } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = transfers.filter((t) => !needle ||
      `${t.reference} ${t.sender} ${t.date} ${shortDate(t.date)} ${money(t.amount)}`.toLowerCase().includes(needle));
    const counts: Record<string, number> = { all: matches.length };
    for (const t of matches) if (t.mark) counts[t.mark.label] = (counts[t.mark.label] ?? 0) + 1;
    const rows = matches.filter((t) => filter === "all" || t.mark?.label === filter);
    if (sort === "reference") rows.sort((a, b) => a.reference.localeCompare(b.reference));
    if (sort === "amount") rows.sort((a, b) => b.amount - a.amount);
    return { rows, counts };
  }, [transfers, query, filter, sort]);

  // An answer can remove its own control, or the entire row in a filtered list.
  const restoreFocus = (trigger: Element | null) => {
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const retry = trigger instanceof HTMLButtonElement && trigger.isConnected && trigger.matches(":enabled");
      const target = retry ? trigger : toggle.current ?? register.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      target?.focus();
    });
  };

  return (
    <section ref={register} className="records" aria-label="Bank transfers">
      <div className="records-tools">
        <input type="search" className="records-field" aria-label="Search transfers by reference, sender, date or amount"
          placeholder="Search transfers" value={query} onChange={(e) => { setQuery(e.target.value); setOpen(null); }} />
        <select className="records-field" aria-label="Sort transfers" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="file">File order</option>
          <option value="amount">Highest amount</option>
          <option value="reference">Reference (A to Z)</option>
        </select>
      </div>
      <Pills<Filter> value={filter} onChange={(id) => { setFilter(id); setOpen(null); }}
        items={filters.map((id) => ({ id, label: id === "all" ? "All" : TRANSFER[id].text, count: counts[id] ?? 0 }))} />
      <p role="status" className={rows.length ? "sr-only" : "py-8 text-sm text-soft"}>
        {rows.length ? plural(rows.length, "transfer") : query.trim() || filter === "all"
          ? "No transfers match. Try another search or filter."
          : "No transfers with this label. Choose All to see the full list."}
      </p>
      {rows.length > 0 && (
        <ul className="records-lines">
          {rows.map((t) => {
            const expanded = open === t._id;
            const label = t.mark && TRANSFER[t.mark.label];
            return (
              <li key={t._id} className={settled.has(t._id) ? "just-settled" : ""}>
                <button
                  ref={expanded ? toggle : undefined} className="records-transfer"
                  aria-expanded={expanded} aria-controls={expanded ? detailId : undefined}
                  onClick={() => setOpen(expanded ? null : t._id)}
                >
                  <span>
                    <span className="num block font-medium">{t.reference || "No reference"}</span>
                    <span className="mt-0.5 block text-[.8125rem] text-soft">
                      {shortDate(t.date) || "No date"}{t.sender && ` · ${t.sender}`}
                    </span>
                  </span>
                  <span className="num text-right font-medium">{money(t.amount)}</span>
                  <span className="records-reason">
                    <span className="records-status" data-tone={label?.tone} title={label?.help}>{label?.text ?? "Awaiting check"}</span>
                    <span className="mt-0.5 block text-soft">{forWhom(ctx, t)}</span>
                  </span>
                  <svg className="records-chevron" aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <path d="m4 7 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                {expanded && <div id={detailId}><Detail key={ctx.data.batch.version} t={t} restoreFocus={restoreFocus} /></div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function forWhom(ctx: ReturnType<typeof useBoard>, t: TransferRow) {
  const mark = t.mark;
  if (!mark || mark.label === "notDues") return null;
  if (mark.label === "fitsNoOne") return "No matching dues";
  if (mark.label === "conflict") return "Check the competing transfers";
  const open = openOptions(t);
  if (!open.length) return "No match shown";
  const shown = open.slice(0, 2).map((o) => who(ctx, o.memberIds, o.part));
  if (mark.label === "placed") return shown[0];
  const more = mark.optionCount > mark.options.length ? " · More candidates" : open.length > 2 ? ` or ${open.length - 2} more` : "";
  return shown.join(" or ") + more;
}

function Detail({ t, restoreFocus }: { t: TransferRow; restoreFocus: (trigger: Element | null) => void }) {
  const ctx = useBoard();
  const [picking, setPicking] = useState(false);
  const [pending, setPending] = useState("");
  const pickerButton = useId();
  const mark = t.mark;
  if (!mark) return <p className="p-4 text-sm text-soft">Waiting for the transfer check.</p>;
  const mine = ctx.data.answers.filter((a) => a.transferId === t._id && a.undoneAt === undefined);
  const decided = mine.some((a) => a.kind !== "ruleOut");
  const options = openOptions(t);

  const save = async (id: string, action: () => Promise<void>) => {
    if (ctx.busy || pending) return;
    const trigger = document.activeElement;
    setPending(id);
    try {
      await action();
    } finally {
      setPending("");
      restoreFocus(trigger);
    }
  };

  return (
    <div className="records-detail" aria-busy={!!pending}>
      <p className="leading-relaxed">{mark.why}</p>
      {mine.map((a) => (
        <div key={a._id} className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span>
            {a.byName} {a.kind === "confirm" ? "confirmed" : a.kind === "ruleOut" ? "ruled out" : "marked this as not dues"}
            {a.kind !== "notDues" && <> <strong className="font-medium">{who(ctx, a.memberIds)}</strong></>}
          </span>
          <Button size="sm" disabled={ctx.busy} onClick={() => void save(a._id, () => ctx.undo(a._id))}>
            {pending === a._id ? "Undoing…" : "Undo"}
          </Button>
        </div>
      ))}
      {!decided && mark.options.length > 0 && (
        <ul className="mt-3 divide-y divide-rule border-y border-dashed border-rule-strong">
          {mark.options.map((o, i) => {
            const names = who(ctx, o.memberIds, o.part);
            return (
              <li key={o.memberIds.join() + o.part} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
                <span className={`min-w-0 flex-1 basis-40 ${o.possible === false ? "text-soft line-through" : "font-medium"}`}>{names}</span>
                {o.possible === false ? (
                  <span className="text-xs text-soft">Ruled out by other transfers</span>
                ) : (
                  <>
                    <Button size="sm" disabled={ctx.busy} aria-label={`Confirm ${names}`}
                      onClick={() => void save(`confirm-${i}`, () => ctx.answer(t._id, o.memberIds.length ? "confirm" : "notDues", o.memberIds))}>
                      {pending === `confirm-${i}` ? "Saving…" : "Confirm"}
                    </Button>
                    {o.memberIds.length === 1 && options.length > 1 && (
                      <Button size="sm" kind="ghost" disabled={ctx.busy} aria-label={`Rule out ${names}`}
                        onClick={() => void save(`rule-${i}`, () => ctx.answer(t._id, "ruleOut", o.memberIds))}>
                        {pending === `rule-${i}` ? "Saving…" : "Rule out"}
                      </Button>
                    )}
                  </>
                )}
              </li>
            );
          })}
          {mark.optionCount > mark.options.length && (
            <li className="py-2 text-sm text-soft">{plural(mark.optionCount - mark.options.length, "other candidate")} omitted. Use “Someone else” to find a member.</li>
          )}
        </ul>
      )}
      {!decided && (
        <ButtonRow className="mt-3">
          <Button size="sm" id={pickerButton} aria-expanded={picking} disabled={ctx.busy} onClick={() => setPicking(!picking)}>Someone else…</Button>
          {mark.label !== "notDues" && !options.some((o) => !o.memberIds.length) && (
            <Button size="sm" disabled={ctx.busy} onClick={() => void save("notDues", () => ctx.answer(t._id, "notDues", []))}>
              {pending === "notDues" ? "Saving…" : "Mark as not dues"}
            </Button>
          )}
        </ButtonRow>
      )}
      {picking && <MemberPicker amount={t.amount}
        onCancel={() => { setPicking(false); document.getElementById(pickerButton)?.focus(); }}
        onPick={(ids) => void save("pick", () => ctx.answer(t._id, "confirm", ids))} />}
    </div>
  );
}

/** Highlights expire even when the verification query refreshes in the meantime. */
function useJustChanged(transfers: TransferRow[]): Set<string> {
  const previous = useRef<Map<string, string> | null>(null);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  useEffect(() => {
    const now = new Map(transfers.map((t) => [t._id as string, t.mark?.label ?? ""]));
    const before = previous.current;
    previous.current = now;
    if (!before) return;
    const diff = new Set([...now].filter(([id, label]) => before.has(id) && before.get(id) !== label).map(([id]) => id));
    if (diff.size) setChanged(diff);
  }, [transfers]);
  useEffect(() => {
    if (!changed.size) return;
    const timer = setTimeout(() => setChanged(new Set()), 1900);
    return () => clearTimeout(timer);
  }, [changed]);
  return changed;
}
