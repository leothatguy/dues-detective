import { normalise, referenceReader, type Member as Listed } from "../convex/matching";

type BankRow = { date: string; amount: number; sender: string; reference: string };
export const tidy = (value: string) => value.trim().replace(/\s+/g, " ");
export const periodKey = (value: string) => tidy(value).toLowerCase();
const key = (value: string) => tidy(value).toUpperCase();

export function sameBankRow(a: BankRow, b: BankRow) {
  return a.date === b.date && a.amount === b.amount &&
    key(a.reference) === key(b.reference) && key(a.sender) === key(b.sender);
}

/** A bank row in the form the period stores it. */
export function bankRow(row: BankRow): BankRow {
  return {
    date: tidy(row.date).slice(0, 10), amount: Math.round(row.amount),
    sender: tidy(row.sender).slice(0, 80), reference: tidy(row.reference).slice(0, 140),
  };
}

type Held = BankRow & {
  _id: string; manual?: boolean;
  mark: { evidence: string; options: { memberIds: string[] }[] } | null;
};

/**
 * Sort the rows of a later bank file against what the period already holds.
 * A statement downloaded again repeats its earlier rows, so each stored row
 * cancels one identical row of the file and only the rest is new. A new row
 * with the date and amount of a payment recorded by hand is held back unless
 * its reference names somebody else: the treasurer decides if it is the same
 * money. Every list holds indexes into `file`.
 */
export function bankImport<T extends Held>(members: Listed[], held: T[], file: BankRow[]) {
  const same = (r: BankRow) => JSON.stringify([r.date, r.amount, key(r.reference), key(r.sender)]);
  const stored = new Map<string, string[]>();
  for (const r of held) stored.set(same(r), [...stored.get(same(r)) ?? [], r._id]);
  const byHand = new Map<string, T[]>();
  for (const r of held) {
    if (!r.manual && (r.reference || r.sender)) continue;
    const day = r.date + "|" + r.amount;
    byHand.set(day, [...byHand.get(day) ?? [], r]);
  }
  const named = byHand.size ? referenceReader(members) : null;
  const taken = new Set<string>();
  const fresh: number[] = [], repeated: number[] = [], recorded: { row: number; transferId: T["_id"] }[] = [];
  file.forEach((row, i) => {
    const copy = stored.get(same(row))?.pop();
    if (copy) {
      taken.add(copy);
      return void repeated.push(i);
    }
    const names = new Set(named?.(row.reference));
    const twin = byHand.get(row.date + "|" + row.amount)?.find((r) => {
      const credited = r.mark?.evidence === "answer" ? r.mark.options[0]?.memberIds ?? [] : [];
      return !taken.has(r._id) && (!names.size || !credited.length || credited.some((id) => names.has(id)));
    });
    if (!twin) return void fresh.push(i);
    taken.add(twin._id);
    recorded.push({ row: i, transferId: twin._id });
  });
  return { fresh, repeated, recorded };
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
