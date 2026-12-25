import { useId, useRef, useState } from "react";
import { money, shortDate } from "../../lib/format";
import { DecisionRecord } from "./DecisionRecord";
import { Button } from "../ui";
import { type BoardData, useBoard, who } from "./context";

const recordedAt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Keep corrections beside the original answer, even after the batch changes. */
export function Activity() {
  const { data } = useBoard();
  return (
    <section className="py-6 [overflow-wrap:anywhere]" aria-label="Answer history">
      <h2 className="text-2xl font-semibold tracking-tight">Answer history</h2>
      <p className="mt-1 text-sm leading-relaxed text-soft">
        {!data.answers.length
          ? "No answers yet. When you give one, you’ll see who answered, when and what they decided."
          : "Undo removes the decision, keeps the bank entry and updates the balances. Saved reports stay the same."}
      </p>
      {data.answers.length > 0 && (
        <ol className="mt-5">
          {data.answers.map((answer) => <Entry key={answer._id} answer={answer} />)}
        </ol>
      )}
      {data.answers.length === 200 && <p className="mt-3 text-sm text-soft">Showing the 200 most recent answers.</p>}
    </section>
  );
}

function Entry({ answer }: { answer: BoardData["answers"][number] }) {
  const ctx = useBoard();
  const row = useRef<HTMLLIElement>(null);
  const description = useId();
  const [undoing, setUndoing] = useState(false);
  const transfer = ctx.transfer.get(answer.transferId);
  const { undoneAt } = answer;
  const undone = undoneAt !== undefined;

  const undo = async () => {
    setUndoing(true);
    try {
      await ctx.undo(answer._id);
    } finally {
      setUndoing(false);
      // Undo removes the focused button. Keep the reading position on this entry.
      if (document.activeElement === document.body || row.current?.contains(document.activeElement)) {
        row.current?.focus({ preventScroll: true });
      }
    }
  };

  return (
    <li ref={row} tabIndex={-1} className="relative pb-5 pl-6 last:pb-0 before:absolute before:top-4 before:bottom-0 before:left-1.5 before:border-l before:border-rule-strong last:before:hidden">
      <span aria-hidden="true" className={`absolute top-5 left-0 h-[13px] w-[13px] rounded-full border-2 ring-4 ring-paper ${undone ? "border-rule-strong bg-paper" : "border-cobalt bg-cobalt"}`} />
      <div className={`rounded-xl border border-rule p-4 sm:p-5 ${undone ? "text-soft" : "bg-sheet"}`}>
        <div id={description}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="num text-sm font-medium">{transfer?.reference || "No reference"}</h3>
            {transfer && (
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-sm text-soft">{shortDate(transfer.date) || "No date"}</span>
                <span className="num font-medium">{money(transfer.amount)}</span>
              </span>
            )}
          </div>
          <p className="mt-2 text-base leading-snug">
            {answer.kind === "notDues" ? "Marked as not dues" : (
              <>
                {answer.kind === "confirm" ? "Confirmed for " : "Ruled out "}
                <strong className="font-semibold">{who(ctx, answer.memberIds)}</strong>
              </>
            )}
          </p>
        </div>
        {answer.note && <p className="mt-2 border-l-2 border-rule-strong pl-3 text-sm whitespace-pre-wrap text-soft">{answer.note}</p>}
        <DecisionRecord answer={answer} history />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3 text-[0.8125rem] text-soft">
          <p>
            {answer.byName} · <time dateTime={new Date(answer._creationTime).toISOString()}>{recordedAt.format(answer._creationTime)}</time>
          </p>
          {undone ? (
            <p role="status" className="font-medium">
              Undone · <time dateTime={new Date(undoneAt).toISOString()}>{recordedAt.format(undoneAt)}</time>
            </p>
          ) : (
            <Button size="sm" disabled={ctx.busy || undoing} aria-describedby={description} onClick={() => void undo()}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" aria-hidden="true">
                <path d="M5.5 2 2 5.5 5.5 9M2 5.5h7.75a4 4 0 0 1 0 8H6" />
              </svg>
              {undoing ? "Undoing…" : "Undo"}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
