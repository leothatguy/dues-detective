import { money, plural, shortDate } from "../../lib/format";
import { matchReason } from "./review";
import { DecisionRecord } from "./DecisionRecord";
import { Button, Mark } from "../ui";
import { useBoard, who, type BoardContext } from "./context";
import { Ledgers } from "./Ledgers";
import { MatchChooser } from "./MatchChooser";

type Choice = NonNullable<BoardContext["data"]["batch"]["question"]>["options"][number];

function reliable({ batch, run }: BoardContext["data"]) {
  return !!batch.question?.exact && !(run?.batchVersion === batch.version && run.status === "disagreed");
}

/** The parent keys this view to the current version so a live change drops an old selection. */
export function Question({ options }: { options: Choice[] }) {
  const ctx = useBoard();
  const { data } = ctx;
  const q = data.batch.question;
  const t = q && ctx.transfer.get(q.transferId);
  if (!q || !t) return null;
  const exact = reliable(data);
  const sample = data.isDemo && exact && data.batch.complete && data.batch.assumptions.paidInFull
    && data.batch.assumptions.everyTransferIsDues && !data.answers.some((a) => !a.undoneAt)
    && t.reference === "GARCIA" && t.amount === 10500 && options.length === 2
    && options.some((o) => o.memberIds.length === 3 && o.memberIds.every((id) =>
      ctx.member.get(id)?.household === "Garcia (Mill Road)"));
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
        <p className="question-hint">
          {sample
            ? "Both families’ dues add up to 105.00. Read the sample reply, then choose the family it names."
            : matchReason(t.mark?.evidence, options, exact, t.amount)}
        </p>
        {sample && (
          <div className="sample-clue">
            <span><strong>{q.unclearTransfers} linked transfers</strong> · {plural(q.settlesAtLeast, "member")} affected</span>
            <details>
              <summary>Read sample reply</summary>
              <blockquote>
                “I sent 35.00 each for Maya, Sofia and Mateo Garcia. We’re the family on Mill Road.”
                <footer>Fictional payer · Demo only</footer>
              </blockquote>
            </details>
          </div>
        )}
        <MatchChooser transfer={t} options={options} compare={canCompare ? <Ledgers /> : undefined}
          onConfirm={(memberIds, note) => ctx.answer(t._id, memberIds.length ? "confirm" : "notDues", memberIds, note)}
          more={options.length >= 24 && <p className="mt-2 text-sm text-soft">Showing up to 24 matches. Use Someone else to search the full list.</p>} />
      </div>
    </section>
  );
}

export function LatestAnswer() {
  const ctx = useBoard();
  const { data } = ctx;
  const latest = data.answers.find((answer) => answer.undoneAt === undefined && answer.atVersion === data.batch.version);
  if (!latest) return null;
  const transfer = ctx.transfer.get(latest.transferId);
  if (!transfer) return null;
  return (
    <section className="saved-match rise" aria-label="Latest answer">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker">Answer saved · {latest.byName}</p>
        <Button disabled={ctx.busy} size="sm" onClick={() => void ctx.undo(latest._id)}>Undo</Button>
      </div>
      <h3>{transfer.reference || shortDate(transfer.date)} · {money(transfer.amount)}</h3>
      <p>{latest.kind === "ruleOut" ? "Ruled out " : latest.kind === "confirm" ? "Confirmed for " : ""}{who(ctx, latest.memberIds)}</p>
      <DecisionRecord key={latest._id} answer={latest} />
    </section>
  );
}
