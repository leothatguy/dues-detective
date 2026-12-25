import type { collections } from "../../shared/collections";
import { money, plural } from "./format";

type PeriodTotals = ReturnType<typeof collections>["totals"];

/** Having no questions left is different from having collected everyone's dues. */
export function periodProgress(t: PeriodTotals, transfers: number, incomplete: boolean) {
  if (incomplete) return {
    title: "Some payments still need checking",
    detail: "Review open payments before relying on these balances.",
    action: "payments",
  } as const;
  if (!transfers) return {
    title: "Ready for the first payment",
    detail: `Your member list is ready. Choose Record payment when money comes in. You can add more members at any time.`,
    action: "members",
  } as const;
  if (t.reviewing) return {
    title: `${plural(t.reviewing, "balance")} to check`,
    detail: "A payment or its split is unclear. Reminders for the affected members are on hold.",
    action: "payments",
  } as const;
  if (t.owing) return {
    title: `${money(t.outstanding)} still outstanding`,
    detail: `${plural(t.owing, "member")} ${t.owing === 1 ? "has" : "have"} a balance. Check the names and amounts before sharing a reminder.`,
    action: "owing",
  } as const;
  return {
    title: "Everyone is paid up",
    detail: `All ${money(t.collected)} collected. Save a report to keep a copy of this period’s results.`,
    action: "report",
  } as const;
}
