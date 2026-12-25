import { normalise } from "../convex/matching";

type BankRow = { date: string; amount: number; sender: string; reference: string };
export const tidy = (value: string) => value.trim().replace(/\s+/g, " ");
export const periodKey = (value: string) => tidy(value).toLowerCase();
const key = (value: string) => tidy(value).toUpperCase();

export function sameBankRow(a: BankRow, b: BankRow) {
  return a.date === b.date && a.amount === b.amount &&
    key(a.reference) === key(b.reference) && key(a.sender) === key(b.sender);
}

/** Manual fields are decimal amounts. Reject extra digits, signs and text
 * instead of guessing whether a separator means thousands or cents. */
export function amountInCents(input: string) {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return 0;
  const cents = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
  return validAmount(cents) ? cents : 0;
}

export const validAmount = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= Math.floor(Number.MAX_SAFE_INTEGER / 2500);

export function validDate(date: string) {
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
}

type Member = { name: string; code: string; household: string; due: number };

/** Allocate unclaimed codes after reserving every code typed by the treasurer. */
export function newMembers(current: Member[], household: string, added: Omit<Member, "household">[]) {
  const family = tidy(household);
  if (!added.length || current.length + added.length > 1500) return { error: "A batch can have up to 1,500 members." };
  if (family.length > 60 || (added.length > 1 && !family)) return { error: "Give this family a household name of up to 60 characters." };
  const codeKey = (code: string) => normalise(code).replace(/ /g, "") || key(code);
  const codes = new Set(current.map((m) => codeKey(m.code)));
  const identities = new Set(current.map((m) => JSON.stringify([key(m.household), key(m.name)])));
  for (const m of added) {
    if (!tidy(m.name) || tidy(m.name).length > 80 || !validAmount(m.due)) return { error: "Enter each member’s name and a positive amount due." };
    const code = codeKey(m.code);
    if (code && (codes.has(code) || tidy(m.code).length > 24)) return { error: "Use a different member code for each person or leave it blank." };
    if (code) codes.add(code);
    const person = JSON.stringify([key(family), key(m.name)]);
    if (identities.has(person)) return { error: "That name already appears in this household. Add a middle name or initial to distinguish two people." };
    identities.add(person);
  }
  let serial = current.length;
  return {
    members: added.map((m) => {
      let code = tidy(m.code);
      if (!code) {
        do { code = "M" + String(++serial).padStart(3, "0"); } while (codes.has(code));
        codes.add(code);
      }
      return { code, name: tidy(m.name), household: family, due: m.due };
    }),
  };
}
