import { money, plural, shortDate } from "../../lib/format";
import { MEMBER } from "../../lib/labels";
import { type BoardData, useBoard, who } from "./context";
import { Reminder } from "./Reminder";

type Answer = BoardData["answers"][number];
type Evidence = NonNullable<Answer["explanation"]>;

function Chain({ answer, evidence }: { answer: Answer; evidence: Evidence }) {
  const ctx = useBoard();
  const { steps, placed } = evidence;
  if (!placed) return null;
  return (
    <>
      <p className="mt-3 font-semibold">{plural(placed, "transfer")} placed</p>
      {steps.length < placed && <p className="text-soft">Showing {steps.length} of {placed} matches in this record.</p>}
      <ol className="mt-1 divide-y divide-rule">
        {steps.map((step, i) => {
          const row = ctx.transfer.get(step.transferId);
          if (!row) return null;
          const excluded = step.excluded && ctx.member.get(step.excluded);
          const prior = excluded && steps.slice(0, i).find((s) => s.memberIds.includes(excluded._id));
          const source = prior && ctx.transfer.get(prior.transferId);
          return (
            <li key={step.transferId} className="flex gap-3 py-2.5">
              <span className="num flex size-6 flex-none items-center justify-center rounded-full bg-tint text-xs text-action">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap justify-between gap-x-3 font-medium">
                  <span className="num text-action">{row.reference || shortDate(row.date) || "No reference"} · {money(row.amount)}</span>
                  <span>{who(ctx, step.memberIds, step.part)}</span>
                </div>
                {answer.transferId === step.transferId && answer.kind === "confirm" ? (
                  <p className="mt-1 text-soft">The treasurer confirmed this match.</p>
                ) : excluded && source ? (
                  <p className="mt-1 text-soft">{excluded.name} was already covered by {source.reference || shortDate(source.date) || "an earlier match"}.</p>
                ) : (
                  <p className="mt-1 text-soft">Only this match fit the checked transfers.</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Activity always reads the frozen version. A draft also requires an
 * independently eligible balance on the live board, even after a reload. */
export function DecisionRecord({ answer, history = false }: { answer: Answer; history?: boolean }) {
  const ctx = useBoard();
  const { data, member, statement } = ctx;
  const evidence = answer.explanation;
  if (!evidence) return null;
  const current = answer.undoneAt === undefined && answer.atVersion === data.batch.version;
  if (current && (!statement.allowReminders || statement.disputed)) {
    return <p className="mt-3 text-sm text-amber">Check the batch before relying on this result.</p>;
  }
  if (!current && !history) return null;

  const { before, after, changes, changed } = evidence;
  const uncovered = changes.filter((c) => c.to === "unpaid" && c.balance).map((c) => c.memberId);
  const reminders = history ? [] : changes.flatMap(({ memberId, to, balance }) => {
    const row = member.get(memberId);
    return row?.mark?.checked && row.mark.label === to && balance && balance > 0 && statement.balances.get(memberId) === balance
      ? [{ member: row, balance }] : [];
  });
  const label = history ? `Replay decision · Version ${answer.atVersion}`
    : reminders.length === 1 ? "Why this reminder?" : reminders.length ? "Why these reminders?" : "How the answer changed this batch";
  return (
    <>
      {!history && before > after && (
        <div className="answer-delta">
          <span>Transfers needing a question</span>
          <strong className="num">{before} <span aria-hidden="true">→</span><span className="sr-only">down to</span> {after}</strong>
        </div>
      )}
      {reminders.length > 0 && (
        <section className="answer-reminders" aria-label="Balances from this answer">
          <h4 className="kicker">Still owed after this answer</h4>
          {reminders.map(({ member, balance }) => (
            <Reminder key={member._id} member={member} balance={balance} showName />
          ))}
        </section>
      )}
      <details className="mt-3 text-sm [overflow-wrap:anywhere]" open={!history && evidence.placed <= 5 && changed <= 6}>
        <summary className="min-h-11 py-3 font-semibold text-action">{label}</summary>
        {history && (
          <p className="mb-2 text-soft">
            {current ? "Recorded with this answer." : "Historical result. Check Members for current balances."}
            {before !== after && ` Transfers needing a question changed from ${before} to ${after}.`}
          </p>
        )}
        <Chain answer={answer} evidence={evidence} />
        {uncovered.length > 0 && uncovered.length <= 3 && (
          <p className="mt-3 rounded-lg bg-tint px-3 py-2">
            After checking the whole batch, no transfer covered dues for {who(ctx, uncovered)}.
          </p>
        )}
        {changed > 0 && (
          <div className="mt-3 border-t border-rule pt-3">
            <h4 className="font-semibold">Who changed · {plural(changed, "member")}</h4>
            {changes.length < changed && <p className="text-soft">Showing {changes.length} of {changed} changes in this record.</p>}
            <ul>
              {changes.map(({ memberId, from, to, balance }) => (
                <li key={memberId} className="flex flex-wrap justify-between gap-x-2 py-1.5">
                  <span>{member.get(memberId)?.name ?? "Unknown member"}</span>
                  <span className="text-soft">{from === to ? "Payment updated · " : `${MEMBER[from].text} → `}<strong className="text-ink">
                    {to === "unpaid" && !balance ? "Needs review" : MEMBER[to].text}{balance && ` · ${money(balance)} due`}
                  </strong></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </details>
    </>
  );
}
