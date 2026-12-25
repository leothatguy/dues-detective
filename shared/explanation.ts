import { getConvexSize } from "convex/values";
import type { Doc, Id } from "../convex/_generated/dataModel";
import type { TransferResult } from "../convex/matching";
import type { resolve } from "../convex/solve";
import { collections } from "./collections";

type Evidence = NonNullable<Doc<"answers">["explanation"]>;
type Step = Evidence["steps"][number];

// Explain an exclusion only if one previously credited person rules out
// every other option. The solver may prove a match by more complex means.
function exclusion(row: TransferResult, credited: Set<string>) {
  const others = row.options.filter((o) => o.possible === false);
  return others[0]?.memberIds.find((id) =>
    credited.has(id) && others.every((o) => o.memberIds.includes(id)));
}

/** Record a short proof from the labels already in the answer transaction.
 * Ids point to the batch's immutable member and bank rows. Each answer is
 * loaded by the solver and by Activity, so retain totals even for large cases. */
export function explainDecision(
  { oldT, oldM, solution, members, transfers, credits }: Awaited<ReturnType<typeof resolve>>,
  answered: Id<"transfers">, version: number,
): Evidence | undefined {
  const result: Evidence = {
    before: Array.from(oldT.values()).filter((t) => t.label === "needsQuestion").length,
    after: 0, placed: 0, changed: 0, steps: [], changes: [],
  };
  const pending = new Map<string, { row: TransferResult; step: Step }>();
  for (const row of solution.transfers) {
    if (row.label === "needsQuestion") result.after++;
    if (!row.checked || row.label !== "placed") continue;
    const previous = oldT.get(row.transferId);
    if (previous?.label !== "needsQuestion" && !(row.transferId === answered && previous?.label !== "placed")) continue;
    const matches = row.options.filter((o) => o.possible !== false);
    const match = matches[0];
    if (matches.length !== 1 || !match.possible || !match.memberIds.length) continue;
    result.placed++;
    if (match.memberIds.length > 12) continue;
    pending.set(row.transferId, { row, step: {
      transferId: row.transferId as Id<"transfers">, memberIds: match.memberIds as Id<"members">[], part: match.part,
    } });
  }

  // Start with the answered transfer, then follow its consequences rather
  // than sorting by bank date. Never infer a link from name similarity.
  const credited = new Set<string>();
  while (pending.size && result.steps.length < 8) {
    let next = pending.get(answered);
    if (!next) {
      for (const entry of pending.values()) {
        const blocked = exclusion(entry.row, credited);
        if (blocked) {
          entry.step.excluded = blocked as Id<"members">;
          next = entry;
          break;
        }
      }
    }
    const { step } = next ?? pending.values().next().value!;
    pending.delete(step.transferId);
    result.steps.push(step);
    if (!step.part) step.memberIds.forEach((id) => credited.add(id));
  }

  for (const member of solution.members) {
    const prior = oldM.get(member.memberId);
    const changedTotal = member.label === "partPaid" && credits.get(member.memberId) !== prior?.confirmedTotal;
    if (!prior || (prior.label === member.label && !changedTotal)) continue;
    result.changed++;
    if (result.changes.length < 12) result.changes.push({
      memberId: member.memberId as Id<"members">, from: prior.label, to: member.label,
    });
  }
  if (!result.changed && !result.placed && result.before === result.after) return;

  // Freeze only balances the ordinary reminder rules would have allowed.
  // A short unmatched transfer can require review even for an unpaid label.
  if (result.changes.some((c) => c.to === "unpaid" || c.to === "partPaid")) {
    const { balances } = collections({
      batch: { version, solvedVersion: version, complete: solution.stats.complete }, run: null,
      members: members.map((m, i) => ({
        ...m, mark: { ...solution.members[i], confirmedTotal: credits.get(m._id) },
      })),
      transfers: transfers.map((t, i) => ({ ...t, mark: solution.transfers[i] })),
    });
    for (const change of result.changes) {
      const balance = balances.get(change.memberId);
      if (balance && balance > 0) change.balance = balance;
    }
  }

  // Keep a prefix so each exclusion still refers to a visible earlier step.
  while (getConvexSize(result) > 1536) {
    if (result.steps.length > 1 || !result.changes.length) result.steps.pop();
    else result.changes.pop();
  }
  return result;
}
