/** How each label is worded and coloured. One place, so the board, the ledgers and the report agree. */
export const TRANSFER = {
  placed: { text: "Placed", tone: "pine", help: "Goes to the same member in every valid matching." },
  doesNotMatter: { text: "Does not matter", tone: "slate", help: "Could go to more than one member, but the same people are paid either way." },
  needsQuestion: { text: "Needs a question", tone: "amber", help: "Could go to more than one member, and the answer changes who is marked paid." },
  notDues: { text: "Not dues", tone: "slate", help: "Left out of the matching." },
  fitsNoOne: { text: "Fits no one", tone: "brick", help: "No member's amount fits under the current assumptions." },
  conflict: { text: "Conflict", tone: "brick", help: "More payments than people who could have made them." },
} as const;

export const MEMBER = {
  paid: { text: "Paid, certain", tone: "pine" },
  partPaid: { text: "Part paid", tone: "amber" },
  unpaid: { text: "Not paid", tone: "brick" },
  depends: { text: "Depends", tone: "amber" },
  conflict: { text: "Conflict", tone: "brick" },
} as const;

export const STATUS = { paid: "Paid", partPaid: "Part paid", unpaid: "Not paid" } as const;

export type Tone = "pine" | "amber" | "slate" | "brick" | "plum" | "plain";
export const TONE: Record<Tone, string> = {
  pine: "bg-pine-soft text-pine border-pine/15",
  amber: "bg-amber-soft text-amber border-amber/20",
  slate: "bg-slate-soft text-slate border-slate/15",
  brick: "bg-brick-soft text-brick border-brick/15",
  plum: "bg-plum-soft text-plum border-plum/15",
  plain: "bg-sheet text-soft border-rule",
};
