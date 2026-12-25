import { money } from "./format";

export function reminderMessage(
  group: string, period: string, name: string, due: number, balance: number,
  carried?: { amount: number; from?: string },
) {
  const when = period && period !== "This period" ? ` for ${period}` : "";
  const paid = due - balance;
  // Only split an untouched balance: a part payment does not say which period it was for.
  const earlier = carried && carried.amount > 0 && carried.amount < due && paid === 0
    ? ` That includes ${money(carried.amount)} carried over from ${carried.from || "an earlier period"}.` : "";
  return [
    `Hi ${name}, a quick reminder about your ${group} dues${when}.`,
    paid > 0
      ? `We’ve recorded ${money(paid)} of ${money(due)}, leaving ${money(balance)} outstanding.`
      : `Our records show ${money(balance)} outstanding.${earlier}`,
    "If you’ve already paid, could you share the date and reference so I can check? Thank you!",
  ].join(" ");
}
