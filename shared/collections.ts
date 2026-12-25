import { unmatchedEvidence } from "../convex/matching";

type Member = {
  _id: string; name: string; code: string; household: string; due: number;
  mark: { checked: boolean; label: string; paidBy?: string | null; confirmedTotal?: number; why?: string } | null;
};
type Transfer = {
  _id: string; amount: number; reference: string;
  mark: { label: string; checked: boolean; options?: { memberIds: string[]; possible: boolean | null; near?: number }[] } | null;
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
  // `difference` is dues counted as paid in full minus the money that arrived for them.
  const totals = { due: 0, collected: 0, outstanding: 0, unresolved: 0, paid: 0, owing: 0, reviewing: 0, difference: 0 };
  const settled = new Map<string, number>();
  const balances = new Map<string, number>();
  const payments = new Map(transfers.map((t) => [t._id, t]));
  const partial = new Map<string, Member[]>();
  const { ids: unmatched, unidentifiedAmounts } = unmatchedEvidence(
    members.map((m) => ({ ...m, id: m._id })),
    transfers.filter((t) => t.mark?.label === "fitsNoOne"),
  );
  for (const m of members) {
    totals.due += m.due;
    const { mark } = m;
    if (ready && mark?.checked) {
      if (mark.label === "paid") {
        balances.set(m._id, 0);
        totals.collected += m.due;
        totals.paid++;
        if (mark.paidBy) settled.set(mark.paidBy, (settled.get(mark.paidBy) ?? 0) + 1);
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

  // A payment inside the allowed difference settles the dues in full. Count
  // the money that arrived, once, and keep the bank fee or rounding apart.
  for (const [id, members] of settled) {
    const open = payments.get(id)?.mark?.options?.filter((o) => o.possible !== false) ?? [];
    const near = open.length === 1 && open[0].memberIds.length === members ? open[0].near ?? 0 : 0;
    totals.collected -= near;
    totals.difference += near;
  }

  // A confirmed household transfer can have a known total but no individual
  // split. Count the money once and withhold individual reminders.
  for (const [id, group] of partial) {
    const payment = payments.get(id);
    const received = group.length === 1 ? group[0].mark?.confirmedTotal ?? payment?.amount : payment?.amount;
    if (!ready || received === undefined || !payment?.mark?.checked || payment.mark.label !== "placed" ||
        group.some((m) => !m.mark?.checked) || received <= 0 ||
        received >= group.reduce((sum, m) => sum + m.due, 0)) continue;
    totals.collected += received;
    totals.unresolved -= received;
    if (group.length === 1) {
      const balance = group[0].due - received;
      if (unidentifiedAmounts.has(balance)) unmatched.add(group[0]._id);
      if (unmatched.has(group[0]._id)) continue;
      balances.set(group[0]._id, balance);
      totals.unresolved -= balance;
      totals.outstanding += balance;
      totals.reviewing--;
      totals.owing++;
    }
  }
  return { totals, balances, unmatched, allowReminders: ready && batch.complete, disputed };
}

const reportStatus = { paid: "Paid", partPaid: "Part paid", unpaid: "Not paid", undecided: "Undecided" };

/** The preview and the frozen copy use the same evidence as the dashboard.
 * A confirmed part payment is still a fact even when its split is unclear. */
export function reportSnapshot(ledger: Ledger) {
  const { totals: progress, balances, unmatched, allowReminders, disputed } = collections(ledger);
  const labels = new Map<string, keyof typeof reportStatus>();
  const totals = { paid: 0, partPaid: 0, unpaid: 0, undecided: 0, collected: progress.collected };
  const reviewNames: string[] = [];
  const reviewIds = new Set<string>();
  const rows = ledger.members.map(({ _id, code, name, household, due, mark }) => {
    let label: keyof typeof reportStatus = "undecided";
    if (!disputed && mark?.checked && mark.label === "partPaid") label = "partPaid";
    else if (balances.has(_id)) label = mark?.label === "paid" ? "paid" : "unpaid";
    labels.set(_id, label);
    totals[label]++;
    const held = !disputed && ledger.batch.version === ledger.batch.solvedVersion && unmatched.has(_id) &&
      mark?.checked && (mark.label === "unpaid" || mark.label === "partPaid");
    if (held) { reviewNames.push(name); reviewIds.add(_id); }
    const reason = held ? "Needs review. An unmatched transfer may belong to this member." : mark?.why ?? "";
    return { code, name, household, due, status: reportStatus[label], reason };
  });
  return { totals, progress, rows, reviewNames, reviewIds, disputed, labels, balances, allowReminders };
}
