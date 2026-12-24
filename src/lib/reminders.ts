import { money } from "./format";

export function reminderMessage(group: string, period: string, name: string, due: number, balance: number) {
  const when = period && period !== "This period" ? ` for ${period}` : "";
  const paid = due - balance;
  return [
    `Hi ${name}, a quick reminder about your ${group} dues${when}.`,
    paid > 0
      ? `We’ve recorded ${money(paid)} of ${money(due)}, leaving ${money(balance)} outstanding.`
      : `Our records show ${money(balance)} outstanding.`,
    "If you’ve already paid, could you share the date and reference so I can check? Thank you!",
  ].join(" ");
}
