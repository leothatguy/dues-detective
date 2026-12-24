import { useEffect, useId, useRef } from "react";
import { money, plural } from "../../lib/format";
import { STATUS } from "../../lib/labels";
import { Button, ButtonRow } from "../ui";
import { useBoard, who, type TransferRow } from "./context";
import { choiceKey, matchImpact, type Match } from "./review";

/** The same member-list figures appear in Review and in a transfer's details. */
export function DuesBreakdown({ choice, amount }: { choice: Match; amount: number }) {
  const { member } = useBoard();
  const members = choice.memberIds.map((id) => member.get(id));
  if (!members.length) return <span className="choice-name">Not a dues payment</span>;
  if (!members.every((m) => m !== undefined)) return <span>Member details unavailable</span>;
  const household = members[0].household;
  const shared = household && members.every((m) => m.household === household);
  const single = members.length === 1;
  const total = members.reduce((sum, m) => sum + m.due, 0);
  return (
    <span className="dues-breakdown">
      <span className="choice-name">{single ? members[0].name : shared ? household : "Combined dues"}</span>
      {single && <span className="mb-2 text-sm text-soft">{members[0].code}{shared && ` · ${household}`}</span>}
      {!single && members.map((m) => (
        <span key={m._id} className="due-line">
          <span>{m.name}</span><span className="num">{money(m.due)}</span>
        </span>
      ))}
      <span className="due-total due-line">
        <span>{single ? "Dues" : "Total due"}</span><span className="num">{money(total)}</span>
      </span>
      {choice.part && <span className="mt-1 block text-xs text-amber">Part payment · {money(total - amount)} short</span>}
    </span>
  );
}

export function MatchOutcome({ transfer, choice }: { transfer: TransferRow; choice: Match }) {
  const ctx = useBoard();
  const impact = matchImpact(ctx.data, transfer, choice);
  const amount = money(transfer.amount);
  return (
    <>
      <p className="font-semibold">
        {choice.memberIds.length
          ? `Count ${amount} as ${choice.part ? "a part payment" : "dues"} for ${who(ctx, choice.memberIds)}.`
          : `Exclude ${amount} from dues. No member will get credit for this transfer.`}
      </p>
      {impact?.changes ? (
        <>
          <p className="mt-2 text-soft">After checking the other transfers, only these payment statuses would change.</p>
          <ul className="mt-1 divide-y divide-cobalt/15">
            {impact.changes.map(({ id, name, status }) => (
              <li key={id} className="flex flex-wrap justify-between gap-x-2 py-1.5">
                <span>{name}</span>
                <strong className={status === "paid" ? "text-pine" : status === "partPaid" ? "text-amber" : "text-brick"}>{STATUS[status]}</strong>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-soft">{impact
          ? `This would settle the payment status of ${plural(impact.settles, "member")}.`
          : "We’ll recheck the other transfers and update who still owes dues."}</p>
      )}
    </>
  );
}

export function MatchPreview({ transfer, choice, onConfirm, onCancel }: {
  transfer: TransferRow; choice: Match; onConfirm: () => void; onCancel: () => void;
}) {
  const { busy } = useBoard();
  const heading = useId();
  const preview = useRef<HTMLElement>(null);
  const key = choiceKey(choice);
  useEffect(() => {
    preview.current?.focus({ preventScroll: true });
    preview.current?.scrollIntoView({ block: "nearest" });
  }, [key]);

  return (
    <section ref={preview} tabIndex={-1} aria-labelledby={heading} className="match-preview scroll-mb-6 text-sm">
      <h3 id={heading} className="kicker mb-2">If you confirm</h3>
      <MatchOutcome transfer={transfer} choice={choice} />
      <ButtonRow className="mt-3">
        <Button kind="primary" disabled={busy} onClick={onConfirm}>
          {busy ? "Saving…" : choice.memberIds.length ? "Confirm match" : "Confirm not dues"}
        </Button>
        <Button kind="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </ButtonRow>
      <p className="mt-2 text-xs text-soft">You can undo this in Activity.</p>
    </section>
  );
}
