import { unmatchedMembers } from "../convex/matching";

type Member = {
  _id: string; name: string; code: string; household: string; due: number;
  mark: { checked: boolean; label: string; paidBy?: string | null } | null;
};
type Transfer = {
  _id: string; amount: number; reference: string;
  mark: { label: string; checked: boolean } | null;
};
type Ledger = {
  batch: { version: number; solvedVersion: number; complete: boolean };
  run: { batchVersion: number; status: string } | null;
  members: Member[];
  transfers: Transfer[];
};

/** Amounts are in minor units. Only assign a balance when the matching
 * evidence supports a specific amount for that member. */
export function collections({ batch, run, members, transfers }: Ledger) {
  const disputed = run?.batchVersion === batch.version && run.status === "disagreed";
  const ready = batch.version === batch.solvedVersion && !disputed;
  const totals = { due: 0, collected: 0, outstanding: 0, unresolved: 0, paid: 0, owing: 0, reviewing: 0 };
  const balances = new Map<string, number>();
  const payments = new Map(transfers.map((t) => [t._id, t]));
  const partial = new Map<string, Member[]>();
  const unmatched = unmatchedMembers(
    members.map((m) => ({ ...m, id: m._id })),
    transfers.filter((t) => t.mark?.label === "fitsNoOne").map((t) => t.reference),
  );
  for (const m of members) {
    totals.due += m.due;
    const { mark } = m;
    if (ready && mark?.checked) {
      if (mark.label === "paid") {
        balances.set(m._id, 0);
        totals.collected += m.due;
        totals.paid++;
        continue;
      }
      if (mark.label === "unpaid" && !unmatched.has(m._id)) {
        balances.set(m._id, m.due);
        totals.outstanding += m.due;
        totals.owing++;
        continue;
      }
    }
    if (mark?.label === "partPaid" && mark.paidBy) {
      const group = partial.get(mark.paidBy) ?? [];
      group.push(m);
      partial.set(mark.paidBy, group);
    }
    totals.unresolved += m.due;
    totals.reviewing++;
  }

  // A confirmed household transfer can have a known total but no individual
  // split. Count the money once and withhold individual reminders.
  for (const [id, group] of partial) {
    const payment = payments.get(id);
    if (!ready || !payment?.mark?.checked || payment.mark.label !== "placed" ||
        group.some((m) => !m.mark?.checked) || payment.amount <= 0 ||
        payment.amount >= group.reduce((sum, m) => sum + m.due, 0)) continue;
    totals.collected += payment.amount;
    totals.unresolved -= payment.amount;
    if (group.length === 1 && !unmatched.has(group[0]._id)) {
      const balance = group[0].due - payment.amount;
      balances.set(group[0]._id, balance);
      totals.unresolved -= balance;
      totals.outstanding += balance;
      totals.reviewing--;
      totals.owing++;
    }
  }
  return { totals, balances, allowReminders: ready && batch.complete, disputed };
}
