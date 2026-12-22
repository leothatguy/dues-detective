import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { money, shortDate } from "../../lib/format";
import { TRANSFER } from "../../lib/labels";
import { Button, Chip, Pills } from "../ui";
import { openOptions, type TransferRow, useBoard, who } from "./context";
import { MemberPicker } from "./MemberPicker";

type Filter = "all" | keyof typeof TRANSFER;

export function Transfers() {
  const ctx = useBoard();
  const { data } = ctx;
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Id<"transfers"> | null>(null);
  const settled = useJustChanged(data.transfers);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: data.transfers.length };
    for (const t of data.transfers) if (t.mark) c[t.mark.label] = (c[t.mark.label] ?? 0) + 1;
    return c;
  }, [data.transfers]);
  const order: Filter[] = ["all", "needsQuestion", "doesNotMatter", "fitsNoOne", "conflict", "notDues", "placed"];
  const rows = data.transfers.filter((t) => filter === "all" || t.mark?.label === filter);

  return (
    <div>
      <div className="px-1 py-4">
        <Pills value={filter} onChange={setFilter} items={order.map((id) => ({ id, label: id === "all" ? "All" : TRANSFER[id].text, count: counts[id] ?? 0 }))} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-rule-strong text-left text-xs uppercase tracking-wider text-faint">
              <th className="w-14 py-2 pl-1 font-medium sm:w-16">Date</th>
              <th className="w-20 py-2 pr-3 text-right font-medium sm:w-24 sm:pr-4">Amount</th>
              <th className="py-2 font-medium">Reference</th>
              <th className="hidden py-2 font-medium sm:table-cell">Label</th>
              <th className="hidden py-2 font-medium sm:table-cell">For</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <Fragment key={t._id}>
                <tr
                  onClick={() => setOpen(open === t._id ? null : t._id)}
                  className={`cursor-pointer border-b border-rule align-top hover:bg-paper/70 ${settled.has(t._id) ? "just-settled" : ""}`}
                >
                  <td className="py-2.5 pl-1 text-soft">{shortDate(t.date)}</td>
                  <td className="num py-2.5 pr-3 text-right sm:pr-4">{money(t.amount)}</td>
                  <td className="py-2.5 pr-1 sm:pr-3">
                    <span className="num">{t.reference || <span className="text-faint">(blank)</span>}</span>
                    <span className="block text-xs text-faint">{t.sender}</span>
                    {/* On a phone the last two columns fold in under the reference. */}
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 sm:hidden">
                      {t.mark && <Chip tone={TRANSFER[t.mark.label].tone}>{TRANSFER[t.mark.label].text}</Chip>}
                      <span className="text-[13px]">{forWhom(ctx, t)}</span>
                    </span>
                  </td>
                  <td className="hidden py-2.5 pr-3 sm:table-cell">
                    {t.mark && <Chip tone={TRANSFER[t.mark.label].tone} title={TRANSFER[t.mark.label].help}>{TRANSFER[t.mark.label].text}</Chip>}
                  </td>
                  <td className="hidden py-2.5 pr-1 sm:table-cell">{forWhom(ctx, t)}</td>
                </tr>
                {open === t._id && (
                  <tr className="border-b border-rule bg-paper/60">
                    <td colSpan={5} className="px-1 py-4 sm:px-4"><Detail t={t} /></td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="py-8 text-center text-sm text-soft">No transfers with this label.</p>}
      </div>
    </div>
  );
}

function forWhom(ctx: ReturnType<typeof useBoard>, t: TransferRow) {
  const mark = t.mark;
  if (!mark) return null;
  if (mark.label === "fitsNoOne") return <span className="text-faint">No one</span>;
  if (mark.label === "notDues") return <span className="text-faint">Not dues</span>;
  const open = openOptions(t);
  if (mark.label === "placed") return who(ctx, open[0]?.memberIds ?? [], open[0]?.part);
  const shown = open.slice(0, 2).map((o) => who(ctx, o.memberIds, o.part));
  const more = mark.optionCount > mark.options.length ? mark.optionCount - 2 : open.length - 2;
  return <span className="text-soft">{shown.join(" or ")}{more > 0 && `, or ${more} more`}</span>;
}

/** The expanded row: the reason in plain words, every possible match, and the actions. */
function Detail({ t }: { t: TransferRow }) {
  const ctx = useBoard();
  const [picking, setPicking] = useState(false);
  const mark = t.mark;
  if (!mark) return null;
  const mine = ctx.data.answers.filter((a) => a.transferId === t._id && a.undoneAt === undefined);
  const decided = mine.some((a) => a.kind !== "ruleOut");

  return (
    <div className="max-w-3xl">
      <p className="leading-relaxed">{mark.why}</p>
      {mine.map((a) => (
        <p key={a._id} className="mt-2 flex flex-wrap items-center gap-2 text-sm text-soft">
          <span>
            {a.byName} {a.kind === "confirm" ? "confirmed" : a.kind === "ruleOut" ? "ruled out" : "marked it not dues"}
            {a.kind !== "notDues" && <>: <strong className="font-medium text-ink">{who(ctx, a.memberIds)}</strong></>}
          </span>
          <Button size="sm" disabled={ctx.busy} onClick={() => void ctx.undo(a._id)}>Undo</Button>
        </p>
      ))}
      {!decided && mark.options.length > 0 && (
        <ul className="mt-3 divide-y divide-rule rounded-xl border border-rule bg-sheet">
          {mark.options.map((o) => (
            <li key={o.memberIds.join() + o.part} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className={`flex-1 ${o.possible === false ? "text-faint line-through" : ""}`}>{who(ctx, o.memberIds, o.part)}</span>
              {o.possible === false ? (
                <span className="text-xs text-faint">covered by another transfer in every valid matching</span>
              ) : (
                <>
                  <Button size="sm" disabled={ctx.busy} onClick={() => void ctx.answer(t._id, o.memberIds.length ? "confirm" : "notDues", o.memberIds)}>It is this</Button>
                  {o.memberIds.length === 1 && mark.options.filter((x) => x.possible !== false).length > 1 && (
                    <Button size="sm" kind="ghost" disabled={ctx.busy} onClick={() => void ctx.answer(t._id, "ruleOut", o.memberIds)}>Rule out</Button>
                  )}
                </>
              )}
            </li>
          ))}
          {mark.optionCount > mark.options.length && (
            <li className="px-3 py-2 text-xs text-soft">and {mark.optionCount - mark.options.length} more possible matches. Use "Someone else" to pick one.</li>
          )}
        </ul>
      )}
      {!decided && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" disabled={ctx.busy} onClick={() => setPicking((p) => !p)}>Someone else…</Button>
          {mark.label !== "notDues" && <Button size="sm" disabled={ctx.busy} onClick={() => void ctx.answer(t._id, "notDues", [])}>It is not dues</Button>}
        </div>
      )}
      {picking && <MemberPicker amount={t.amount} onCancel={() => setPicking(false)} onPick={(ids) => { setPicking(false); void ctx.answer(t._id, "confirm", ids); }} />}
    </div>
  );
}

/** Rows whose label changed in the last update, so they can flash as they settle. */
function useJustChanged(transfers: TransferRow[]): Set<string> {
  const previous = useRef<Map<string, string> | null>(null);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  useEffect(() => {
    const now = new Map(transfers.map((t) => [t._id as string, t.mark?.label ?? ""]));
    const before = previous.current;
    previous.current = now;
    if (!before) return;
    const diff = new Set([...now].filter(([id, label]) => before.has(id) && before.get(id) !== label).map(([id]) => id));
    if (!diff.size) return;
    setChanged(diff);
    const timer = setTimeout(() => setChanged(new Set()), 1900);
    return () => clearTimeout(timer);
  }, [transfers]);
  return changed;
}
