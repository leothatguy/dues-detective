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
