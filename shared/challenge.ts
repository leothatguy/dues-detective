import { solve, type Member, type Transfer } from "../convex/matching";

export const dues = 3500;
export const family = ["Ada", "Ben", "Chidi", "Dara", "Emeka", "Fola", "Grace"];
const members: Member[] = family.map((id, i) => ({
  id, code: `OK${i + 1}`, name: `${id} Okoro`, household: "Okoro", due: dues,
}));

/** The exercise uses the same solver as a batch. A partial selection is a
 * draft. Only include the answer when the chosen dues cover the transfer. */
export function checkFamily(count: number, picked: string[]) {
  const transfers: Transfer[] = [
    { id: "first", reference: "ADA OKORO", sender: "", date: "2026-11-02", amount: dues },
  ];
  if (count) transfers.push({ id: "later", reference: "OKORO", sender: "", date: "2026-11-11", amount: count * dues });
  const answered = count > 0 && picked.length === count;
  const result = solve({
    members, transfers, assumptions: { everyTransferIsDues: true, paidInFull: true },
    answers: answered ? [{ kind: "confirm", transferId: "later", memberIds: picked }] : [],
  });
  const conflict = result.transfers.some((row) => row.label === "conflict");
  const matches = result.transfers[1]?.options.filter((o) => o.possible).length ?? 0;
  const paid = result.members.filter((row) => row.checked && row.label === "paid");
  const owing = result.members.filter((row) => row.checked && row.label === "unpaid");
  // Do not name anyone for a reminder while the two receipts conflict.
  const resolved = result.stats.complete && !conflict && paid.length + owing.length === family.length;
  return {
    members: result.members,
    received: transfers.reduce((sum, t) => sum + t.amount, 0),
    matches, conflict, answered, paid: paid.length,
    outstanding: resolved ? owing.length * dues : undefined,
    reminders: resolved ? owing.map((m) => m.memberId) : [],
  };
}
