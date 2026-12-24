import { money, shortDate } from "./format";

type Payment = { amount: number; date: string; reference: string };

// Bank narratives can include account details. Only carry short, simple
// references into a draft. Keep the sender and possible members out of it.
function briefReference(reference: string) {
  const text = reference.trim();
  if (!/^[\p{L}\p{M}\d '’-]{1,48}$/u.test(text) || !/\p{L}/u.test(text)) return "";
  if (text.replace(/\D/g, "").length > 4 || /\b(account|acct|iban|pin|password|otp|cvv|card|passcode)(?=\b|\d)/i.test(text)) return "";
  return text;
}

export function payerQuestion(group: string, period: string, payment: Payment) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(payment.date) ? shortDate(payment.date) : "";
  const reference = briefReference(payment.reference);
  const when = period && period !== "This period" ? ` ${period}` : "";
  return [
    `Hi! I’m checking${when} dues for ${group}.`,
    `We received ${money(payment.amount)}${date ? ` on ${date}` : ""}${reference ? ` with the reference “${reference}”` : ""}.`,
    "Could you let me know whose dues this covers or if it was for something else? Thanks!",
  ].join(" ");
}
