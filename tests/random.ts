import type { Answer, Assumptions, Member, Transfer } from "../convex/matching";

// A tiny seeded random generator so failures can be replayed.
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Ada", "Tobi", "Sade", "Kemi", "Chidi", "Bola"];
const LAST = ["Okafor", "Bello", "Eze", "Mensah"];

export function randomBatch(seed: number) {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const members: Member[] = [];
  const households = 2 + Math.floor(r() * 4);
  for (let h = 0; h < households; h++) {
    const last = pick(LAST);
    const size = 1 + Math.floor(r() * 3);
    for (let k = 0; k < size; k++) {
      members.push({
        id: "m" + members.length,
        code: "C" + (100 + members.length),
        name: `${pick(FIRST)} ${r() < 0.85 ? last : pick(LAST)}`,
        household: r() < 0.8 ? "H" + h : "",
        due: r() < 0.5 ? 7000 : 3500,
      });
    }
  }
  const transfers: Transfer[] = [];
  const count = 1 + Math.floor(r() * 6);
  for (let i = 0; i < count; i++) {
    const m = pick(members);
    const mates = members.filter((x) => x.household && x.household === m.household && x.id !== m.id);
    const also = mates.length && r() < 0.3 ? [pick(mates)] : [];
    const amount = [m, ...also].reduce((s, x) => s + x.due, 0);
    const style = r();
    const [first, last] = m.name.split(" ");
    const reference =
      style < 0.15 ? m.code : style < 0.35 ? m.name : style < 0.6 ? last : style < 0.75 ? first : style < 0.85 ? "DUES MARCH" : "";
    transfers.push({
      id: "t" + i,
      date: `2026-03-${String(1 + Math.floor(r() * 27)).padStart(2, "0")}`,
      amount: r() < 0.1 ? amount - 1500 : amount,
      sender: r() < 0.5 ? m.name : "",
      reference,
    });
  }
  const assumptions: Assumptions = { everyTransferIsDues: r() < 0.7, paidInFull: r() < 0.7 };
  const answers: Answer[] = [];
  if (r() < 0.3) answers.push({ kind: "notDues", transferId: pick(transfers).id });
  if (r() < 0.3) answers.push({ kind: "ruleOut", transferId: pick(transfers).id, memberId: pick(members).id });
  return { members, transfers, assumptions, answers };
}

/** The same batches with amounts a bank fee or a rounding might produce, and a difference of 1.00 allowed. */
export function nearBatch(seed: number) {
  const batch = randomBatch(seed);
  const r = rng(seed + 7919);
  const shifts = [-150, -100, -50, -1, 1, 50, 100, 150];
  const transfers = batch.transfers.map((t) => (r() < 0.45 ? { ...t, amount: t.amount - shifts[Math.floor(r() * shifts.length)] } : t));
  return { ...batch, transfers, assumptions: { ...batch.assumptions, tolerance: 100 } };
}

const CLUB_FIRST = ["Ada", "Tobi", "Sade", "Kemi", "Chidi", "Bola", "Maya", "Leo", "Sofia", "Mateo", "Diego", "Priya",
  "Omar", "Lena", "Noah", "Ife", "Zara", "Hugo", "Mina", "Kofi", "Ruth", "Sam", "Tola", "Uche"];
const CLUB_LAST = ["Okafor", "Bello", "Eze", "Mensah", "Garcia", "Novak", "Khan", "Silva", "Adams", "Musa", "Reyes", "Cole"];

/**
 * A made-up club with the truth attached: which members each transfer really
 * paid for. Built to be confusing on purpose. Eight to 21 households draw their
 * surname from a short list, so several families share one, and most references
 * are a surname, a first name or nothing at all. Nobody is paid for twice, each
 * transfer covers members of one household and every amount is exact, so the
 * truth is always one of the valid ledgers.
 */
export function clubWithTruth(seed: number) {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const members: Member[] = [];
  const households = 8 + Math.floor(r() * 14);
  const surnames = CLUB_LAST.slice(0, 4 + Math.floor(r() * 8));
  const homes: Member[][] = [];
  for (let h = 0; h < households; h++) {
    const last = pick(surnames);
    const size = 1 + Math.floor(r() * 4);
    const used = new Set<string>();
    const home: Member[] = [];
    for (let k = 0; k < size; k++) {
      let first = pick(CLUB_FIRST);
      while (used.has(first)) first = pick(CLUB_FIRST);
      used.add(first);
      const m = { id: "m" + members.length, code: "C" + (100 + members.length), name: `${first} ${last}`, household: "H" + h, due: r() < 0.35 ? 7000 : 3500 };
      members.push(m);
      home.push(m);
    }
    homes.push(home);
  }
  const transfers: Transfer[] = [];
  const truth = new Map<string, string[]>();
  for (const home of homes) {
    if (r() < 0.25) continue; // this household has not paid yet
    const left = [...home];
    while (left.length) {
      if (r() < 0.2) { left.shift(); continue; } // this person has not paid
      const n = left.length > 1 && r() < 0.55 ? 1 + Math.floor(r() * left.length) : 1;
      const covered = left.splice(0, n);
      const [first, last] = covered[0].name.split(" ");
      const style = r();
      const reference = covered.length > 1
        ? (style < 0.75 ? last.toUpperCase() : style < 0.9 ? "DUES" : "")
        : (style < 0.12 ? covered[0].code : style < 0.3 ? covered[0].name.toUpperCase() : style < 0.7 ? last.toUpperCase() : style < 0.88 ? first.toUpperCase() : "");
      const id = "t" + transfers.length;
      transfers.push({
        id, date: `2026-11-${String(1 + Math.floor(r() * 27)).padStart(2, "0")}`,
        amount: covered.reduce((s, x) => s + x.due, 0), sender: "", reference,
      });
      truth.set(id, covered.map((x) => x.id));
    }
  }
  return { members, transfers, truth };
}
