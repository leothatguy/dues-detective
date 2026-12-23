import type { BoardData, TransferRow } from "./context";

type Choice = NonNullable<BoardData["batch"]["question"]>["options"][number];

export function choiceKey(choice: Pick<Choice, "memberIds" | "part">) {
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
