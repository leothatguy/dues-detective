import { reportSnapshot } from "../../shared/collections";

type Ledger = Parameters<typeof reportSnapshot>[0];
type Member = Pick<Ledger["members"][number], "name" | "code" | "household" | "due">;
type Transfer = { date: string; amount: number; sender: string; reference: string };

// Keep thousands separators out of numeric cells, including in reusable files.
const decimal = (minor: number) => (minor / 100).toFixed(2);
const memberCells = (m: Member) => [m.code, m.name, m.household, decimal(m.due)];
const headings = ["Code", "Name", "Household", "Due"];

export function memberRows(members: Member[]) {
  return [headings, ...members.map(memberCells)];
}

export function bankRows(transfers: Transfer[]) {
  return [
    ["Date", "Amount", "Sender", "Reference"],
    ...transfers.map((t) => [t.date, decimal(t.amount), t.sender, t.reference]),
  ];
}

/** Rebuild the same per-member evidence used by the report. A blank amount
 * means review is needed, whereas 0.00 is a verified zero. */
export function balanceRows(ledger: Ledger) {
  const { rows, balances } = reportSnapshot(ledger);
  return [
    [...headings, "Paid", "Remaining", "Status"],
    ...rows.map((row, i) => {
      const remaining = balances.get(ledger.members[i]._id);
      const amounts = remaining === undefined ? ["", ""] : [decimal(row.due - remaining), decimal(remaining)];
      return [...memberCells(row), ...amounts, row.status];
    }),
  ];
}

export function savedRows(rows: Array<Member & { status: string; reason: string }>) {
  return [
    ["Code", "Member", "Household", "Due", "Status", "Reason"],
    ...rows.map((row) => [...memberCells(row), row.status, row.reason]),
  ];
}
