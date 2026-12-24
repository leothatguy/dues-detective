import { useEffect, useRef, useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { listNames, money, plural, shortDate } from "../../lib/format";
import { choiceKey, matchReason, notDues } from "./review";
import { MEMBER } from "../../lib/labels";
import { Button, Mark } from "../ui";
import { useBoard, who, type BoardContext } from "./context";
import { DuesBreakdown, MatchPreview } from "./MatchReview";
import { MemberPicker } from "./MemberPicker";

type MemberId = Id<"members">;
type Choice = NonNullable<BoardContext["data"]["batch"]["question"]>["options"][number];

function reliable({ batch, run }: BoardContext["data"]) {
  return !!batch.question?.exact && !(run?.batchVersion === batch.version && run.status === "disagreed");
}

/** The parent keys this view to the current version so a live change drops an old selection. */
export function Question({ options, compare }: { options: Choice[]; compare: () => void }) {
  const ctx = useBoard();
  const { data, busy } = ctx;
  const [selection, setSelection] = useState<number | "manual" | "notDues" | null>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selection === null && trigger.current) {
      (trigger.current.isConnected ? trigger.current : picker.current)?.focus();
      trigger.current = null;
    }
  }, [selection]);
  const preview = (button: HTMLButtonElement, choice: typeof selection) => {
    trigger.current = button;
    setSelection(choice);
  };
  const q = data.batch.question;
  const t = q && ctx.transfer.get(q.transferId);
  if (!q || !t) return null;
  const exact = reliable(data);
  const selected = typeof selection === "number" ? options[selection] : selection === "notDues" ? notDues : null;
  const confirm = (ids: MemberId[]) => void ctx.answer(t._id, "confirm", ids);
  const canCompare = t.mark?.ledgerA != null && t.mark.ledgerB != null && t.mark.ledgerA !== t.mark.ledgerB;
  return (
    <section className="question-slip" aria-labelledby="next-question">
      <div className="bank-stub">
        <Mark />
        <div className="min-w-0">
          <div className="stub-caption">Bank reference</div>
          <div className="stub-reference">{t.reference || "No reference"}</div>
        </div>
        <div className="stub-total">
          <div className="stub-caption">Received</div>
          <div className="num">{money(t.amount)}</div>
        </div>
      </div>
      <div className="question-body">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="kicker">Next question</p>
          <span className="text-[.8125rem] text-soft">
            Bank export · {shortDate(t.date) || "No date"}{t.sender && ` · From ${t.sender}`}
          </span>
        </div>
        <h2 id="next-question">Whose dues does this cover?</h2>
        <p className="question-hint">{matchReason(t.mark?.evidence, options, exact, t.amount)}</p>
        <div className="match-guide">
          <h3>Dues from the member list</h3>
          <span>{data.isDemo ? "Try a match without saving" : "Select a match to preview"}</span>
        </div>
        <div className="match-options" role="group" aria-label="Possible matches">
          {options.map((option, i) => (
            <button key={choiceKey(option)} aria-pressed={selection === i} disabled={busy}
              onClick={(event) => preview(event.currentTarget, i)}>
              <DuesBreakdown choice={option} amount={t.amount} />
            </button>
          ))}
        </div>
        {options.length >= 24 && <p className="mt-2 text-sm text-soft">Showing up to 24 matches. Use Someone else to search the full list.</p>}
        {selection === "manual" ? (
          <MemberPicker onCancel={() => setSelection(null)} onPick={confirm} amount={t.amount} />
        ) : (
          <>
            {selected && (
              <MatchPreview transfer={t} choice={selected} onCancel={() => setSelection(null)}
                onConfirm={() => selected.memberIds.length ? confirm(selected.memberIds) : void ctx.answer(t._id, "notDues", [])} />
            )}
            <div className="question-tools">
              <button ref={picker} type="button" disabled={busy} onClick={(event) => preview(event.currentTarget, "manual")}>Someone else…</button>
              <button type="button" disabled={busy} onClick={(event) => preview(event.currentTarget, "notDues")}>It is not dues</button>
              {canCompare && <button type="button" className="compare-link" onClick={compare}>Compare ledgers <span aria-hidden="true">→</span></button>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function LatestAnswer({ previous }: { previous?: BoardContext["data"] }) {
  const ctx = useBoard();
  const { data } = ctx;
  const latest = data.answers.find((answer) => !answer.undoneAt && answer.atVersion === data.batch.version);
  if (!latest) return null;
  const transfer = ctx.transfer.get(latest.transferId);
  if (!transfer) return null;
  const before = previous?.batch.version === latest.atVersion - 1 ? previous : undefined;
  const placed = before?.transfers.filter((t) =>
    t.mark?.label === "needsQuestion" && ctx.transfer.get(t._id)?.mark?.label === "placed") ?? [];
  const changes = before?.members.filter((m) => m.mark?.label !== ctx.member.get(m._id)?.mark?.label) ?? [];
  return (
    <section className="saved-match rise" aria-label="Latest answer">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker">Answer saved · {latest.byName}</p>
        <Button disabled={ctx.busy} size="sm" onClick={() => void ctx.undo(latest._id)}>Undo</Button>
      </div>
      <h3>{transfer.reference || shortDate(transfer.date)} · {money(transfer.amount)}</h3>
      <p>{latest.kind === "ruleOut" ? "Ruled out " : latest.kind === "confirm" ? "Confirmed for " : ""}{who(ctx, latest.memberIds)}</p>
      {placed.length > 0 && <p className="mt-3 text-sm text-soft"><strong>{plural(placed.length, "transfer")} placed</strong> · {listNames(placed.map((row) => row.reference || shortDate(row.date)))}</p>}
      {changes.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3 text-sm">
          <h4 className="font-semibold">Who changed</h4>
          <ul>
            {changes.map((m) => {
              const current = ctx.member.get(m._id)?.mark;
              return current && m.mark && (
                <li key={m._id} className="flex flex-wrap justify-between gap-x-2 py-1.5">
                  <span>{m.name}</span>
                  <span className="text-soft">{MEMBER[m.mark.label].text} → <strong className="text-ink">{MEMBER[current.label].text}</strong></span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
