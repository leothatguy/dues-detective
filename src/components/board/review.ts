import { money } from "../../lib/format";
import type { BoardData, TransferRow } from "./context";

type Choice = NonNullable<BoardData["batch"]["question"]>["options"][number];

export type Match = Pick<Choice, "memberIds" | "part"> & { near?: number };

export function choiceKey(choice: Match) {
  return (choice.part ? "part-" : "full-") + [...choice.memberIds].sort().join(",");
}

/** A background check can rule out a match or settle the transfer without
 * changing the batch version or rewriting the original question. */
export function reviewOptions(
  question: { options: Choice[] },
  mark: Pick<NonNullable<TransferRow["mark"]>, "label" | "options"> | null,
) {
  if (mark?.label !== "needsQuestion") return [];
  const excluded = new Set(mark.options.filter((o) => o.possible === false).map(choiceKey));
  return question.options.filter((o) => o.memberIds.length && !excluded.has(choiceKey(o)));
}

export const notDues: Match = { memberIds: [], part: false };

export function matchReason(evidence: string | undefined, options: Match[], exact: boolean, amount: number) {
  if (!exact) return "We couldn’t verify every possible match. Check the payer’s receipt before choosing.";
  if (evidence === "none") {
    return "The bank reference doesn’t identify a member. These suggestions use the amount received. Check with the payer.";
  }
  if (options.some((o) => o.part)) {
    return "This could be a part payment. Ask the payer who it covers and how much they meant to pay.";
  }
  if (options.length === 1) return "Check with the payer that this transfer was for the dues shown below.";
  const which = options.length === 2 ? "Both options" : "Several options";
  return `${which} match the bank reference and add up to ${money(amount)}. Check the receipt or ask the payer.`;
}

/** With more than two possible ledgers, one example can include unrelated
 * changes. Only name outcomes when the choice singles out one ledger. */
export function matchImpact(data: BoardData, transfer: TransferRow, choice: Match) {
  const { batch, run } = data;
  const q = batch.question;
  const label = transfer.mark;
  if (!q?.exact || q.transferId !== transfer._id || label?.label !== "needsQuestion" ||
    (run?.batchVersion === batch.version && run.status === "disagreed")) return;
  const key = choiceKey(choice);
  const option = q.options.find((o) => choiceKey(o) === key);
  if (!option?.settles || label.options.some((o) => o.possible === false && choiceKey(o) === key)) return;

  const count = { settles: option.settles, changes: undefined };
  if (batch.ledgers !== 2 || !label.checked || label.group == null || label.ledgerA === label.ledgerB) return count;
  const side = (["ledgerA", "ledgerB"] as const).find((keyName) => {
    const index = label[keyName];
    const match = index != null && label.options[index];
    return match && choiceKey(match) === key;
  });
  if (!side) return count;
  const ids = new Set<Match["memberIds"][number]>();
  for (const { mark } of data.transfers) {
    if (!mark || mark.group !== label.group) continue;
    for (const i of [mark.ledgerA, mark.ledgerB]) {
      if (i != null) mark.options[i]?.memberIds.forEach((id) => ids.add(id));
    }
  }
  const changes = data.members.flatMap(({ _id, name, mark }) =>
    ids.has(_id) && mark?.checked && mark.label === "depends" && mark.ledgerA !== mark.ledgerB
      ? [{ id: _id, name, status: mark[side] }] : []);
  return changes.length === count.settles ? { ...count, changes } : count;
}

/** Only preselect a placement the batch has verified. A short list alone
 * is not proof, especially during a background check. */
export function placedChoice(
  mark: Pick<NonNullable<TransferRow["mark"]>, "label" | "checked" | "options"> | null,
  disputed: boolean,
) {
  if (disputed || mark?.label !== "placed" || !mark.checked) return;
  const open = mark.options.filter((o) => o.possible !== false);
  if (open.length === 1 && open[0].possible === true && open[0].memberIds.length) return open[0];
}
