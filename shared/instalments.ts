import { money, solve, type Solution, type SolveInput, type Transfer } from "../convex/matching";

/**
 * A member may receive one dues credit per period. Several bank rows can
 * supply that credit only if the treasurer individually confirmed each row
 * for that one member. Never pool by sender, household, code or amount.
 */
export function solvePayments(input: SolveInput) {
  const confirmed = new Map<string, string>();
  for (const a of input.answers ?? []) {
    if (a.kind === "confirm" && a.memberIds.length === 1) confirmed.set(a.transferId, a.memberIds[0]);
  }
  const groups = new Map<string, Transfer[]>();
  for (const row of input.transfers) {
    const id = confirmed.get(row.id);
    if (!id) continue;
    const rows = groups.get(id) ?? [];
    rows.push(row);
    groups.set(id, rows);
  }
  const bundled = new Map<string, { rows: Transfer[]; total: number; name: string; due: number }>();
  const byMember = new Map(input.members.map((m) => [m.id, m]));
  const omitted = new Set<string>();
  const tolerance = input.assumptions.tolerance ?? 0;
  for (const [id, rows] of groups) {
    if (rows.length < 2) continue;
    const member = byMember.get(id);
    const total = rows.reduce((n, row) => n + row.amount, 0);
    // Keep overpayments in the original solver so they show up as conflicts.
    if (!member || total > member.due + tolerance || !Number.isSafeInteger(total)) continue;
    bundled.set(rows[0].id, { rows, total, name: member.name, due: member.due });
    for (const row of rows.slice(1)) omitted.add(row.id);
  }

  const credits = new Map<string, number>();
  if (!bundled.size) return { solution: solve(input), credits };
  const transfers = input.transfers.filter((row) => !omitted.has(row.id)).map((row) => {
    const bundle = bundled.get(row.id);
    return bundle ? { ...row, amount: bundle.total } : row;
  });
  const solution = solve({ ...input, transfers });
  // The independent solver sees exactly the same single credit. Show the
  // original rows in the register and keep their references and dates intact.
  const labels = new Map<string, Solution["transfers"][number]>();
  for (const row of solution.transfers) {
    const bundle = bundled.get(row.transferId);
    if (!bundle) {
      labels.set(row.transferId, row);
      continue;
    }
    const { rows, total, due, name } = bundle;
    const id = confirmed.get(row.transferId)!;
    const mark = solution.members.find((m) => m.memberId === id)!;
    const reliable = row.checked && row.label === "placed" && mark.checked &&
      (mark.label === "paid" || mark.label === "partPaid");
    const why = reliable
      ? `${rows.length} confirmed payments for ${name} cover ${money(total)} of ${money(due)}.`
      : `Review the ${rows.length} payments recorded for ${name} before counting them.`;
    mark.why = why;
    if (reliable) credits.set(id, total);
    for (const original of rows) labels.set(original.id, { ...row, transferId: original.id, why });
  }
  solution.transfers = input.transfers.map((row) => labels.get(row.id)!);
  return { solution, credits };
}
