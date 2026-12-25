import { listNames, money, plural } from "../../lib/format";
import { STATUS } from "../../lib/labels";
import { useBoard, who, type TransferRow } from "./context";
import { matchImpact, type Match } from "./review";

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
      {!choice.part && !!choice.near && (
        <span className="mt-1 block text-xs text-soft">
          {money(Math.abs(choice.near))} {choice.near > 0 ? "under" : "over"} the dues · counts as paid in full
        </span>
      )}
    </span>
  );
}

type Selection = { transfer: TransferRow; choice: Match };

/** The amount and the people being credited are always visible before saving.
 * Only name a consequence when it follows from every matching for this choice. */
export function MatchSummary({ transfer, choice }: Selection) {
  const ctx = useBoard();
  const impact = ctx.statement.allowReminders ? matchImpact(ctx.data, transfer, choice) : undefined;
  const unpaid = impact?.changes?.filter((change) => change.status === "unpaid").map((change) => change.name);
  let effect = "We’ll recheck the other payments and update balances.";
  if (choice.part && choice.memberIds.length > 1) effect = "This payment falls short. Individual balances will need review.";
  else if (unpaid?.length && unpaid.length <= 3) effect = `${listNames(unpaid)} would have no matching payment.`;
  else if (impact) effect = `This would settle the payment status of ${plural(impact.settles, "member")}.`;
  return (
    <div className="mb-3 rounded-lg bg-tint px-3 py-2.5 text-sm [overflow-wrap:anywhere]" role="status">
      <p className="kicker mb-1 text-action">If you confirm</p>
      <p className="font-semibold">
        {choice.memberIds.length
          ? `Apply this ${money(transfer.amount)} payment to ${who(ctx, choice.memberIds)}.`
          : `Exclude ${money(transfer.amount)} from dues. No member will get credit for this payment.`}
      </p>
      {choice.memberIds.length > 0 && <p className="mt-1 text-soft">{effect} No messages will be sent.</p>}
    </div>
  );
}

export function MatchOutcome({ transfer, choice }: Selection) {
  const ctx = useBoard();
  const impact = ctx.statement.allowReminders ? matchImpact(ctx.data, transfer, choice) : undefined;
  if (!impact?.changes) {
    const members = choice.memberIds.map((id) => ctx.member.get(id));
    return (
      <>
        {members.every((m) => m !== undefined) && (
          <dl className="mb-2">
            <div className="flex flex-wrap justify-between gap-x-2"><dt>Payment received</dt><dd className="num">{money(transfer.amount)}</dd></div>
            <div className="flex flex-wrap justify-between gap-x-2"><dt>Dues on the member list</dt><dd className="num">{money(members.reduce((sum, m) => sum + m.due, 0))}</dd></div>
          </dl>
        )}
        <p className="text-soft">
          {choice.part ? "This payment is below the full dues. Check any earlier payments before following up."
            : "Check the selected names against the receipt or the payer’s reply. See updated balances in Members after you confirm."}
        </p>
      </>
    );
  }
  return (
    <>
      <p className="mt-2 text-soft">Only these members would change status after we check the other payments.</p>
      <ul className="mt-1 divide-y divide-cobalt/15">
        {impact.changes.map(({ id, name, status }) => (
          <li key={id} className="flex flex-wrap justify-between gap-x-2 py-1.5">
            <span>{name}</span>
            <strong className={status === "paid" ? "text-pine" : status === "partPaid" ? "text-amber" : "text-brick"}>{STATUS[status]}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}
