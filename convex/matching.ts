/**
 * Dues Detective matching engine. Pure TypeScript: no database, no network.
 * Convex mutations call it inside the same transaction that stores an answer,
 * and the Daytona CP-SAT solver (convex/daytona.ts) re-checks its labels.
 *
 * The idea: a bank transfer marked "OKAFOR 70.00" may fit several members.
 * A first-match tool picks one and may mark the wrong person paid. This engine
 * looks at EVERY valid way to match the whole batch (a "ledger") and reports:
 *   - placed:        the transfer goes to the same member(s) in every ledger
 *   - doesNotMatter: ledgers differ, but the same people are paid either way
 *   - needsQuestion: ledgers differ on who is paid, so a person must decide
 * Then it picks the question whose answer settles the most undecided members,
 * and two ledgers that differ as much as possible, so the treasurer can see
 * what is at stake before asking anyone.
 *
 * Rules: a member is paid at most once; one transfer may cover several members
 * of one household; the reference text is evidence, the sender name is only a
 * hint (a parent or spouse often pays). Three settings are the treasurer's call:
 * "every transfer is dues", "amounts are paid in full" and how far an amount
 * may differ from the dues (bank fees, rounding) and still count as full.
 */

export type Member = { id: string; code: string; name: string; household: string; due: number };
export type Transfer = { id: string; date: string; amount: number; sender: string; reference: string };
/** `tolerance` is in minor units. It is used only when no dues add up exactly. */
export type Assumptions = { everyTransferIsDues: boolean; paidInFull: boolean; tolerance?: number };
export type Answer =
  | { kind: "confirm"; transferId: string; memberIds: string[] }
  | { kind: "ruleOut"; transferId: string; memberId: string }
  | { kind: "notDues"; transferId: string };

export type Evidence = "code" | "fullName" | "partName" | "none" | "answer";
export type TransferLabel =
  | "placed" | "doesNotMatter" | "needsQuestion" | "notDues" | "fitsNoOne" | "conflict";
export type MemberLabel = "paid" | "partPaid" | "unpaid" | "depends" | "conflict";
export type Status = "paid" | "partPaid" | "unpaid";

/** One possible match. Empty memberIds means "this transfer is not dues".
 * `near` is how far the dues exceed the amount when the match relies on the allowed difference. */
export type Option = { memberIds: string[]; part: boolean; possible: boolean | null; near?: number };
export type TransferResult = {
  transferId: string; label: TransferLabel; evidence: Evidence; why: string;
  options: Option[]; group: number | null; checked: boolean;
  ledgerA: number | null; ledgerB: number | null; // indexes into options
};
export type MemberResult = {
  memberId: string; label: MemberLabel; why: string; paidBy: string | null;
  checked: boolean; ledgerA: Status; ledgerB: Status;
};
export type Question = {
  transferId: string; group: number; settlesAtLeast: number; unclearTransfers: number;
  exact: boolean; options: { memberIds: string[]; part: boolean; settles: number; near?: number }[];
};
/** Transfers that had to be solved together. `unclear` means more than one valid ledger. */
export type Group = { id: number; transferIds: string[]; ledgers: number | null; conflict: boolean; unclear: boolean };
export type Solution = {
  transfers: TransferResult[]; members: MemberResult[]; groups: Group[];
  question: Question | null; questions: Question[];
  stats: { readFromReference: number; workedOut: number; searchNodes: number; complete: boolean };
};
export type SolveInput = {
  members: Member[]; transfers: Transfer[]; assumptions: Assumptions; answers?: Answer[];
  enumerationCap?: number; nodeBudget?: number;
};

const PAID = 1, PART = 2, UNPAID = 4;
const single = (mask: number) => mask === PAID || mask === PART || mask === UNPAID;

/** Label every transfer and member, pick the next question and two ledgers. */
export function solve(input: SolveInput): Solution {
  const { members, transfers, assumptions } = input;
  const cap = input.enumerationCap ?? 4000;
  const budget = { left: input.nodeBudget ?? 400_000, used: 0 };
  const names = new Names(members);
  const ans = indexAnswers(input.answers ?? [], names);

  // Step 1: possible matches for each transfer (amounts must add up, text narrows).
  const cands: Candidates[] = transfers.map((t) => candidatesFor(t, members, names, assumptions, ans));

  // Step 2: transfers that share a possible member must be solved together.
  const comps = components(cands, members.length);

  // Step 3: for each group, look at every valid ledger (or prove facts one by one).
  const tOut: TransferResult[] = transfers.map((t, i) => baseTransferResult(t, cands[i], names));
  const mMask = new Uint8Array(members.length); // statuses seen across valid ledgers
  const mChecked = new Uint8Array(members.length).fill(1);
  const mConflict = new Uint8Array(members.length);
  const mA = new Uint8Array(members.length).fill(UNPAID);
  const mB = new Uint8Array(members.length).fill(UNPAID);
  const mInPlay = new Uint8Array(members.length);
  const groups: Group[] = [];
  const questions: Question[] = [];
  let readFromReference = 0, workedOut = 0, complete = true;

  for (const comp of comps) {
    const r = analyse(comp, cands, cap, budget);
    if (!r.complete) complete = false;
    const unclear = !r.conflict && comp.t.some((_, k) => r.feasible[k].filter((f) => f !== 0).length > 1);
    const trivial = comp.t.length === 1 && cands[comp.t[0]].options.length === 1;
    const groupId = trivial ? null : groups.length;
    comp.m.forEach((gm, k) => {
      mInPlay[gm] = 1;
      mMask[gm] = r.mask[k]; mA[gm] = r.statusA[k]; mB[gm] = r.statusB[k];
      if (!r.memberChecked[k]) mChecked[gm] = 0;
      if (r.conflict) mConflict[gm] = 1;
    });
    comp.t.forEach((gt, k) => {
      const out = tOut[gt], f = r.feasible[k];
      out.options.forEach((o, j) => { o.possible = r.conflict ? null : f[j] === 1 ? true : f[j] === 0 ? false : null; });
      out.group = groupId;
      out.ledgerA = r.choiceA[k] < 0 ? null : r.choiceA[k];
      out.ledgerB = r.choiceB[k] < 0 ? null : r.choiceB[k];
      out.checked = r.conflict || !f.includes(-1);
      out.label = transferLabel(k, r, cands[gt]);
      if (out.label === "placed") {
        if (comp.t.length === 1 && cands[gt].options.length === 1) readFromReference++; else workedOut++;
      }
    });
    if (groupId !== null) {
      groups.push({ id: groupId, transferIds: comp.t.map((gt) => transfers[gt].id), ledgers: r.ledgers, conflict: r.conflict, unclear });
      const q = r.conflict || !unclear ? null : pickQuestion(comp, r, cands, transfers, members, groupId, tOut);
      if (q) questions.push(q);
    }
  }

  // Step 4: plain-words reasons.
  const mOut: MemberResult[] = members.map((m, i) => {
    const label: MemberLabel = mConflict[i] ? "conflict"
      : !mInPlay[i] ? "unpaid"
      : !mChecked[i] ? "depends"
      : mMask[i] === PAID ? "paid" : mMask[i] === PART ? "partPaid" : mMask[i] === UNPAID ? "unpaid" : "depends";
    return {
      memberId: m.id, label, why: "", paidBy: null, checked: !!mChecked[i],
      ledgerA: statusName(mA[i]), ledgerB: statusName(mB[i]),
    };
  });
  explain(transfers, members, cands, tOut, mOut, names, assumptions.tolerance ?? 0);

  questions.sort((a, b) => b.settlesAtLeast - a.settlesAtLeast || a.options.length - b.options.length);
  return {
    transfers: tOut, members: mOut, groups, question: questions[0] ?? null, questions,
    stats: { readFromReference, workedOut, searchNodes: budget.used, complete },
  };
}

// ───────────────────────── text evidence ─────────────────────────

/** Words that often appear in a reference but never identify a member. */
const NOISE = new Set(
  ("DUES DUE FEE FEES SUB SUBS SUBSCRIPTION MEMBERSHIP MEMBER PAYMENT PAY CLUB JUNIOR JUNIORS ADULT ADULTS " +
    "FAMILY ANNUAL MONTHLY TERM SEASON REF FROM FOR AND THE MR MRS MS MISS DR KIDS CHILD CHILDREN SON DAUGHTER " +
    "JAN FEB MAR APR MAY JUN JUL AUG SEP SEPT OCT NOV DEC JANUARY FEBRUARY MARCH APRIL JUNE JULY AUGUST " +
    "SEPTEMBER OCTOBER NOVEMBER DECEMBER TRANSFER BANK FASTER FP BACS").split(" "),
);

export function normalise(s: string): string {
  return s.toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f'’`]/g, "").replace(/[^A-Z0-9]+/g, " ").trim();
}
function words(s: string): string[] {
  const n = normalise(s);
  return n ? n.split(" ") : [];
}

class Names {
  readonly code: string[]; readonly first: string[]; readonly last: string[]; readonly all: string[][];
  readonly byId = new Map<string, number>();
  readonly households = new Map<string, number[]>();
  readonly householdOf: number[][] = [];
  readonly members: Member[];
  constructor(members: Member[]) {
    this.members = members;
    this.code = []; this.first = []; this.last = []; this.all = [];
    members.forEach((m, i) => {
      this.byId.set(m.id, i);
      const w = words(m.name).filter((x) => x.length >= 2);
      this.all.push(w);
      this.first.push(w[0] ?? "");
      this.last.push(w[w.length - 1] ?? "");
      this.code.push(normalise(m.code).replace(/ /g, ""));
      const h = m.household.trim() ? "h:" + normalise(m.household) : "m:" + i;
      const list = this.households.get(h) ?? [];
      list.push(i);
      this.households.set(h, list);
    });
    members.forEach((_, i) => {
      const m = members[i];
      const h = m.household.trim() ? "h:" + normalise(m.household) : "m:" + i;
      this.householdOf.push(this.households.get(h)!);
    });
  }
  name(i: number): string { return this.members[i].name; }
  list(idx: number[]): string {
    const n = idx.map((i) => this.name(i));
    return n.length <= 1 ? n.join("") : n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
  }
}

type Opt = { m: number[]; part: boolean; notDues: boolean; hint: number; near: number };
type Candidates = {
  evidence: Evidence; options: Opt[]; skipped: "notDues" | null;
  named: number[]; token: string; ruledOut: number[];
};
type AnswerIndex = {
  notDues: Set<string>; confirm: Map<string, number[]>; ruleOut: Map<string, Set<number>>;
};

function indexAnswers(answers: Answer[], names: Names): AnswerIndex {
  const out: AnswerIndex = { notDues: new Set(), confirm: new Map(), ruleOut: new Map() };
  for (const a of answers) {
    if (a.kind === "notDues") out.notDues.add(a.transferId);
    else if (a.kind === "confirm") {
      const idx = a.memberIds.map((id) => names.byId.get(id)).filter((x): x is number => x !== undefined);
      if (idx.length) out.confirm.set(a.transferId, idx.sort((x, y) => x - y));
    } else {
      const i = names.byId.get(a.memberId);
      if (i === undefined) continue;
      const set = out.ruleOut.get(a.transferId) ?? new Set<number>();
      set.add(i);
      out.ruleOut.set(a.transferId, set);
    }
  }
  return out;
}

/** Every subset of `pool` (one household) that adds up to `target`, give or take `slack`, and touches `must`. */
function subsetsThatAddUp(pool: number[], must: Set<number> | null, target: number, members: Member[], slack = 0): number[][] {
  const out: number[][] = [];
  if (pool.length > 12) {
    for (const i of pool) if (Math.abs(members[i].due - target) <= slack && (!must || must.has(i))) out.push([i]);
    return out;
  }
  for (let mask = 1; mask < 1 << pool.length; mask++) {
    let sum = 0, touches = !must;
    for (let b = 0; b < pool.length; b++) {
      if (mask & (1 << b)) { sum += members[pool[b]].due; if (must?.has(pool[b])) touches = true; }
    }
    if (Math.abs(sum - target) > slack || !touches) continue;
    const set: number[] = [];
    for (let b = 0; b < pool.length; b++) if (mask & (1 << b)) set.push(pool[b]);
    out.push(set);
  }
  return out;
}

function readReference(reference: string, names: Names) {
  const ref = words(reference);
  const refSet = new Set(ref);
  for (let i = 0; i + 1 < ref.length; i++) refSet.add(ref[i] + ref[i + 1]); // "M 014" -> "M014"

  const byCode: number[] = [], byFull: number[] = [], byPart: number[] = [];
  let token = "";
  names.members.forEach((_, i) => {
    if (names.code[i].length >= 2 && refSet.has(names.code[i])) { byCode.push(i); return; }
    const first = names.first[i], last = names.last[i];
    if (first && last && first !== last && refSet.has(first) && refSet.has(last)) { byFull.push(i); return; }
    const hit = names.all[i].find((w) => !NOISE.has(w) && !/^\d+$/.test(w) && refSet.has(w));
    if (hit) { byPart.push(i); token = token || hit; }
  });

  const named = [...byCode, ...byFull].sort((x, y) => x - y);
  const evidence: Evidence = byCode.length ? "code" : byFull.length ? "fullName" : byPart.length ? "partName" : "none";
  const anchor = named.length ? named : byPart;
  return { evidence, named, anchor, token };
}

/** A stray bank row can name someone or exactly cover an outstanding
 * instalment. Either is a reason to check before asking for payment. */
export function unmatchedEvidence(members: Member[], rows: Pick<Transfer, "amount" | "reference">[]) {
  const ids = new Set<string>();
  const unidentifiedAmounts = new Set<number>();
  if (rows.length) {
    const names = new Names(members);
    for (const row of rows) {
      const { anchor } = readReference(row.reference, names);
      if (!anchor.length) unidentifiedAmounts.add(row.amount);
      for (const i of anchor) ids.add(members[i].id);
    }
  }
  return { ids, unidentifiedAmounts };
}

/** Who a reference names. The member list is read once for many rows. */
export function referenceReader(members: Member[]) {
  const names = new Names(members);
  return (reference: string) => readReference(reference, names).anchor.map((i) => members[i].id);
}

function candidatesFor(t: Transfer, members: Member[], names: Names, a: Assumptions, ans: AnswerIndex): Candidates {
  const base: Candidates = { evidence: "none", options: [], skipped: null, named: [], token: "", ruledOut: [] };
  if (ans.notDues.has(t.id)) return { ...base, evidence: "answer", skipped: "notDues" };
  const tolerance = a.tolerance ?? 0;
  const owed = (s: number[]) => s.reduce((sum, i) => sum + members[i].due, 0);
  const confirmed = ans.confirm.get(t.id);
  if (confirmed) {
    const short = owed(confirmed) - t.amount;
    const near = Math.abs(short) <= tolerance ? short : 0;
    return { ...base, evidence: "answer", options: [{ m: confirmed, part: short > tolerance, notDues: false, hint: 0, near }] };
  }

  const { evidence, named, anchor, token } = readReference(t.reference, names);
  const senderSet = new Set(words(t.sender));
  const sets: number[][] = [];
  const seen = new Set<string>();
  const push = (s: number[]) => { const k = s.join(","); if (!seen.has(k)) { seen.add(k); sets.push(s); } };
  const collect = (slack: number) => {
    if (anchor.length) {
      // The transfer pays for someone it names, perhaps with others in the same household.
      const must = new Set(anchor);
      const done = new Set<number[]>();
      for (const i of anchor) {
        const pool = names.householdOf[i];
        if (done.has(pool)) continue;
        done.add(pool);
        subsetsThatAddUp(pool, must, t.amount, members, slack).forEach(push);
      }
    } else {
      // Nothing usable in the reference: anyone whose amount fits.
      for (const pool of names.households.values()) subsetsThatAddUp(pool, null, t.amount, members, slack).forEach(push);
    }
  };
  collect(0);
  // The allowed difference is a fallback. A transfer that fits someone exactly
  // keeps exactly the options it had, so the setting never unsettles it.
  const slack = sets.length ? 0 : tolerance;
  if (slack) collect(slack);

  const hintOf = (s: number[]) =>
    s.reduce((n, i) => n + names.all[i].filter((w) => senderSet.has(w)).length, 0);
  let options: Opt[] = sets.map((m) => ({ m, part: false, notDues: false, hint: hintOf(m), near: owed(m) - t.amount }));
  if (!a.paidInFull) {
    const pool = anchor.length ? anchor : members.map((_, i) => i);
    for (const i of pool) {
      if (members[i].due - t.amount > slack && t.amount > 0) options.push({ m: [i], part: true, notDues: false, hint: hintOf([i]) - 0.5, near: 0 });
    }
  }
  const ruled = ans.ruleOut.get(t.id);
  if (ruled) options = options.filter((o) => !o.m.some((i) => ruled.has(i)));
  options.sort((x, y) => y.hint - x.hint || x.m.length - y.m.length || x.m[0] - y.m[0]);
  // With "every transfer is dues" off, a transfer with no usable reference may be something else.
  if (!a.everyTransferIsDues && evidence === "none") options.push({ m: [], part: false, notDues: true, hint: -1, near: 0 });

  return { evidence, options, skipped: null, named, token, ruledOut: ruled ? [...ruled] : [] };
}

// ───────────────────────── groups ─────────────────────────

type Comp = {
  t: number[]; // transfer indexes
  m: number[]; // member indexes
  opts: number[][][]; // per transfer, per option: local member indexes
};

function components(cands: Candidates[], memberCount: number): Comp[] {
  const parent = cands.map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const owner = new Int32Array(memberCount).fill(-1);
  cands.forEach((c, ti) => {
    if (!c.options.length) return;
    for (const o of c.options) for (const mi of o.m) {
      if (owner[mi] === -1) owner[mi] = ti; else parent[find(ti)] = find(owner[mi]);
    }
  });
  const byRoot = new Map<number, number[]>();
  cands.forEach((c, ti) => {
    if (!c.options.length) return;
    const r = find(ti);
    const list = byRoot.get(r) ?? [];
    list.push(ti);
    byRoot.set(r, list);
  });
  const out: Comp[] = [];
  for (const t of byRoot.values()) {
    const local = new Map<number, number>();
    const m: number[] = [];
    const opts = t.map((ti) => cands[ti].options.map((o) => o.m.map((mi) => {
      let k = local.get(mi);
      if (k === undefined) { k = m.length; local.set(mi, k); m.push(mi); }
      return k;
    })));
    out.push({ t, m, opts });
  }
  return out;
}

// ───────────────────────── search ─────────────────────────

type Budget = { left: number; used: number };
type Allow = (t: number, o: number) => boolean;

/**
 * Depth-first search over one group. Always branches on the transfer with the
 * fewest options left, so forced matches are followed first. `onFound` returns
 * true to stop. Returns "all" when the whole space was covered.
 */
function search(comp: Comp, allow: Allow | null, budget: Budget, onFound: (choice: Int16Array) => boolean): "all" | "stopped" | "budget" {
  const n = comp.t.length;
  const used = new Uint8Array(comp.m.length);
  const choice = new Int16Array(n).fill(-1);
  const free = (t: number, o: number) => {
    if (allow && !allow(t, o)) return false;
    for (const k of comp.opts[t][o]) if (used[k]) return false;
    return true;
  };
  const rec = (assigned: number): "all" | "stopped" | "budget" => {
    if (assigned === n) return onFound(choice) ? "stopped" : "all";
    if (budget.left-- <= 0) return "budget";
    budget.used++;
    let best = -1, bestCount = Infinity;
    for (let t = 0; t < n; t++) {
      if (choice[t] !== -1) continue;
      let c = 0;
      for (let o = 0; o < comp.opts[t].length; o++) if (free(t, o)) c++;
      if (c < bestCount) { best = t; bestCount = c; if (c <= 1) break; }
    }
    if (bestCount === 0) return "all";
    for (let o = 0; o < comp.opts[best].length; o++) {
      if (!free(best, o)) continue;
      for (const k of comp.opts[best][o]) used[k] = 1;
      choice[best] = o;
      const r = rec(assigned + 1);
      for (const k of comp.opts[best][o]) used[k] = 0;
      choice[best] = -1;
      if (r !== "all") return r;
    }
    return "all";
  };
  return rec(0);
}

type Analysis = {
  conflict: boolean; complete: boolean; ledgers: number | null;
  feasible: Int8Array[]; // per transfer, per option: 1 yes, 0 no, -1 not proven
  mask: Uint8Array; memberChecked: Uint8Array;
  matters: Uint8Array; // per transfer: does its answer change who can be paid?
  choiceA: Int16Array; choiceB: Int16Array; statusA: Uint8Array; statusB: Uint8Array;
  all: Int16Array[] | null; // every valid ledger, when the group is small enough to list
};

function statusesOf(comp: Comp, cands: Candidates[], choice: Int16Array): Uint8Array {
  const s = new Uint8Array(comp.m.length).fill(UNPAID);
  for (let t = 0; t < comp.t.length; t++) {
    const part = cands[comp.t[t]].options[choice[t]].part;
    for (const k of comp.opts[t][choice[t]]) s[k] = part ? PART : PAID;
  }
  return s;
}
function differences(a: Uint8Array, b: Uint8Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

function analyse(comp: Comp, cands: Candidates[], cap: number, budget: Budget): Analysis {
  const n = comp.t.length;
  const feasible = comp.opts.map((o) => new Int8Array(o.length).fill(-1));
  const mask = new Uint8Array(comp.m.length);
  const memberChecked = new Uint8Array(comp.m.length).fill(1);
  const hintOf = (c: Int16Array) => c.reduce((s, o, t) => s + cands[comp.t[t]].options[o].hint, 0);
  const witness = (c: Int16Array) => {
    for (let t = 0; t < n; t++) feasible[t][c[t]] = 1;
    const s = statusesOf(comp, cands, c);
    for (let k = 0; k < s.length; k++) mask[k] |= s[k];
    return s;
  };

  // First try to list every valid ledger. Small groups finish here, exactly.
  const all: Int16Array[] = [];
  const listing = { left: Math.min(budget.left, 20 * cap + 2000), used: 0 };
  const listed = cap > 0 ? search(comp, null, listing, (c) => { all.push(c.slice()); return all.length > cap; }) : "stopped";
  budget.left -= listing.used;
  budget.used += listing.used;
  if (listed === "all") {
    if (!all.length) return emptyAnalysis(comp, feasible, true);
    const statuses = all.map(witness);
    for (const f of feasible) for (let o = 0; o < f.length; o++) if (f[o] === -1) f[o] = 0;
    let a = 0;
    for (let i = 1; i < all.length; i++) if (hintOf(all[i]) > hintOf(all[a])) a = i;
    let b = a, far = 0;
    for (let i = 0; i < all.length; i++) {
      const d = differences(statuses[a], statuses[i]);
      if (d > far) { far = d; b = i; }
    }
    if (b === a && all.length > 1) b = a === 0 ? 1 : 0; // same people paid, different routing
    // A transfer matters when its answer changes which paid/unpaid outcomes remain possible.
    const keys = statuses.map((s) => s.join(""));
    const matters = new Uint8Array(n);
    for (let t = 0; t < n; t++) {
      const outcomes = new Map<number, Set<string>>();
      all.forEach((c, i) => {
        const set = outcomes.get(c[t]) ?? new Set<string>();
        set.add(keys[i]);
        outcomes.set(c[t], set);
      });
      const sets = [...outcomes.values()];
      matters[t] = sets.some((x) => x.size !== sets[0].size || [...x].some((k) => !sets[0].has(k))) ? 1 : 0;
    }
    return {
      conflict: false, complete: true, ledgers: all.length, feasible, mask, memberChecked, matters,
      choiceA: all[a], choiceB: all[b], statusA: statuses[a], statusB: statuses[b], all,
    };
  }

  // Too many ledgers to list: prove each fact with its own search, reusing every ledger found.
  const pool: { c: Int16Array; s: Uint8Array }[] = all.slice(0, 64).map((c) => ({ c, s: witness(c) }));
  all.slice(64).forEach(witness);
  let complete = true;
  const prove = (allow: Allow): boolean | null => {
    const box: { c: Int16Array | null } = { c: null };
    const r = search(comp, allow, budget, (c) => { box.c = c.slice(); return true; });
    if (box.c) { if (pool.length < 256) pool.push({ c: box.c, s: witness(box.c) }); else witness(box.c); return true; }
    if (r === "budget") { complete = false; return null; }
    return false;
  };
  if (!pool.length) {
    const any = prove(() => true);
    if (any === false) return emptyAnalysis(comp, feasible, true);
    if (any === null) return emptyAnalysis(comp, feasible, false);
  }
  for (let t = 0; t < n; t++) for (let o = 0; o < comp.opts[t].length; o++) {
    if (feasible[t][o] !== -1) continue;
    const r = prove((tt, oo) => tt !== t || oo === o);
    if (r === false) feasible[t][o] = 0;
  }
  for (let k = 0; k < comp.m.length; k++) {
    if (mask[k] & UNPAID) continue;
    const r = prove((tt, oo) => !comp.opts[tt][oo].includes(k));
    if (r === null) memberChecked[k] = 0;
  }
  for (let t = 0; t < n; t++) for (let o = 0; o < comp.opts[t].length; o++) {
    if (feasible[t][o] === -1) for (const k of comp.opts[t][o]) memberChecked[k] = 0;
  }
  let a = 0;
  for (let i = 1; i < pool.length; i++) if (hintOf(pool[i].c) > hintOf(pool[a].c)) a = i;
  let b = a, far = 0;
  for (let i = 0; i < pool.length; i++) {
    const d = differences(pool[a].s, pool[i].s);
    if (d > far) { far = d; b = i; }
  }
  // Without the full list, a transfer is only cleared when nobody in the group is undecided.
  let settled = true;
  for (let k = 0; k < comp.m.length; k++) if (!single(mask[k]) || !memberChecked[k]) settled = false;
  const matters = new Uint8Array(n).fill(settled ? 0 : 1);
  return {
    conflict: false, complete, ledgers: null, feasible, mask, memberChecked, matters,
    choiceA: pool[a].c, choiceB: pool[b].c, statusA: pool[a].s, statusB: pool[b].s, all: null,
  };
}

function emptyAnalysis(comp: Comp, feasible: Int8Array[], provenConflict: boolean): Analysis {
  const blank = new Int16Array(comp.t.length).fill(-1);
  const unpaid = new Uint8Array(comp.m.length).fill(UNPAID);
  return {
    conflict: provenConflict, complete: provenConflict, ledgers: provenConflict ? 0 : null, feasible,
    mask: new Uint8Array(comp.m.length).fill(provenConflict ? UNPAID : PAID | UNPAID),
    memberChecked: new Uint8Array(comp.m.length).fill(provenConflict ? 1 : 0),
    matters: new Uint8Array(comp.t.length).fill(1),
    choiceA: blank, choiceB: blank, statusA: unpaid, statusB: unpaid, all: null,
  };
}

function transferLabel(k: number, r: Analysis, c: Candidates): TransferLabel {
  if (r.conflict) return "conflict";
  const f = r.feasible[k];
  const open: number[] = [];
  for (let o = 0; o < f.length; o++) if (f[o] !== 0) open.push(o);
  if (open.length === 1 && f[open[0]] === 1) return c.options[open[0]].notDues ? "notDues" : "placed";
  if (f.includes(-1) || open.some((o) => c.options[o].notDues)) return "needsQuestion";
  return r.matters[k] ? "needsQuestion" : "doesNotMatter";
}

// ───────────────────────── the question ─────────────────────────

/**
 * Choose the transfer to ask about. For each unclear transfer and each answer
 * the treasurer could give, count how many undecided members that answer would
 * settle. Prefer the transfer whose WORST answer settles the most.
 */
function pickQuestion(
  comp: Comp, r: Analysis, cands: Candidates[], transfers: Transfer[], members: Member[],
  groupId: number, tOut: TransferResult[],
): Question | null {
  const asks: number[] = [];
  comp.t.forEach((gt, k) => { if (tOut[gt].label === "needsQuestion") asks.push(k); });
  if (!asks.length) return null;
  const undecided: number[] = [];
  for (let m = 0; m < comp.m.length; m++) if (!single(r.mask[m]) || !r.memberChecked[m]) undecided.push(m);
  const build = (k: number, settles: (o: number) => number, exact: boolean): Question => {
    const gt = comp.t[k];
    const options = cands[gt].options
      .map((o, j) => ({ o, j }))
      .filter(({ j }) => r.feasible[k][j] !== 0)
      .map(({ o, j }) => ({ memberIds: o.m.map((i) => members[i].id), part: o.part, settles: settles(j), ...(o.near ? { near: o.near } : {}) }));
    return {
      transferId: transfers[gt].id, group: groupId, exact, unclearTransfers: asks.length,
      settlesAtLeast: options.length ? Math.min(...options.map((o) => o.settles)) : 0, options,
    };
  };

  if (!r.all) {
    // Group too large to list: ask about the transfer with the fewest possible answers.
    // A transfer with one answer left has nothing to ask. Its match only awaits proof.
    const open = (k: number) => r.feasible[k].filter((f) => f !== 0).length;
    const real = asks.filter((k) => open(k) > 1);
    if (!real.length) return null;
    let best = real[0];
    for (const k of real) if (open(k) < open(best) || (open(k) === open(best) && transfers[comp.t[k]].date < transfers[comp.t[best]].date)) best = k;
    return build(best, () => 0, false);
  }

  const statuses = r.all.map((c) => statusesOf(comp, cands, c));
  let best: Question | null = null, bestAvg = -1;
  for (const k of asks) {
    const settled = new Map<number, number>();
    let weighted = 0;
    for (let o = 0; o < comp.opts[k].length; o++) {
      if (r.feasible[k][o] !== 1) continue;
      const seen = new Uint8Array(comp.m.length);
      let count = 0;
      r.all.forEach((c, i) => {
        if (c[k] !== o) return;
        count++;
        for (const m of undecided) seen[m] |= statuses[i][m];
      });
      const done = undecided.filter((m) => single(seen[m])).length;
      settled.set(o, done);
      weighted += done * count;
    }
    const q = build(k, (o) => settled.get(o) ?? 0, true);
    const avg = weighted / r.all.length;
    const better = !best
      || q.settlesAtLeast > best.settlesAtLeast
      || (q.settlesAtLeast === best.settlesAtLeast && (avg > bestAvg + 1e-9
        || (Math.abs(avg - bestAvg) < 1e-9 && (q.options.length < best.options.length
          || (q.options.length === best.options.length && transfers[comp.t[k]].date < transferDate(transfers, best.transferId))))));
    if (better) { best = q; bestAvg = avg; }
  }
  return best;
}
function transferDate(transfers: Transfer[], id: string): string {
  return transfers.find((t) => t.id === id)?.date ?? "";
}

// ───────────────────────── reasons in plain words ─────────────────────────

export function money(minor: number): string {
  return (minor / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]}` : iso;
}
export function describeTransfer(t: Transfer): string {
  return `the ${money(t.amount)} on ${shortDate(t.date)}`;
}
function statusName(s: number): Status {
  return s === PAID ? "paid" : s === PART ? "partPaid" : "unpaid";
}

function baseTransferResult(t: Transfer, c: Candidates, names: Names): TransferResult {
  const options: Option[] = c.options.map((o) => ({
    memberIds: o.m.map((i) => names.members[i].id), part: o.part, possible: null, ...(o.near ? { near: o.near } : {}),
  }));
  const label: TransferLabel = c.skipped === "notDues" ? "notDues" : "fitsNoOne";
  return { transferId: t.id, label, evidence: c.evidence, why: "", options, group: null, checked: true, ledgerA: null, ledgerB: null };
}

function explain(
  transfers: Transfer[], members: Member[], cands: Candidates[],
  tOut: TransferResult[], mOut: MemberResult[], names: Names, tolerance: number,
): void {
  const payers = members.map(() => [] as { t: number; sharedPart: boolean }[]);
  const misfit = new Map<number, number>(); // member -> a transfer that names them but does not fit
  cands.forEach((c, ti) => { if (tOut[ti].label === "fitsNoOne") c.named.forEach((mi) => misfit.set(mi, ti)); });
  const people = (o: Opt) => names.list(o.m);
  const off = (o: Opt) => `${money(Math.abs(o.near))} ${o.near > 0 ? "under" : "over"}`;
  const exactly = tolerance ? `within ${money(tolerance)} of` : "exactly";
  const orList = (parts: string[]) => (parts.length <= 1 ? parts.join("") : parts.slice(0, -1).join(", ") + " or " + parts[parts.length - 1]);

  tOut.forEach((out, ti) => {
    const t = transfers[ti], c = cands[ti];
    const open = c.options.filter((_, j) => out.options[j].possible !== false);
    open.forEach((o) => o.m.forEach((mi) => payers[mi].push({ t: ti, sharedPart: o.part && o.m.length > 1 })));
    const basis =
      c.evidence === "code" ? "The reference gives the member code"
      : c.evidence === "fullName" ? "The reference gives the full name"
      : c.evidence === "partName" ? `The reference says ${c.token}`
      : c.evidence === "answer" ? "You confirmed this"
      : "The reference has nothing usable";
    switch (out.label) {
      case "notDues":
        out.why = c.skipped ? "You marked this as not dues."
          : "Everyone it could be for is paid by another transfer, so it is not dues.";
        break;
      case "fitsNoOne":
        out.why = c.ruledOut.length ? "You ruled out everyone this could be for."
          : c.named.length ? `${basis} of ${names.list(c.named)}, who owes ${orList([...new Set(c.named.map((i) => money(members[i].due)))])}, not ${money(t.amount)}.`
          : c.evidence === "partName" ? `${basis}, but no member or household with that name owes ${exactly} ${money(t.amount)}.`
          : `${basis}, and no member or household owes ${exactly} ${money(t.amount)}.`;
        break;
      case "conflict":
        out.why = `${basis}${c.options.length === 1 ? ` (${people(c.options[0])})` : ""}, but the transfers in this group cannot all be dues: more payments than people who could have made them.`;
        break;
      case "placed": {
        const o = open[0];
        const due = money(o.m.reduce((sum, i) => sum + members[i].due, 0));
        const amount = o.part ? `Part payment of ${money(t.amount)} towards ${due} due for ${people(o)}.`
          : o.near ? `${money(t.amount)} is ${off(o)} the ${due} owed, inside the difference you allow.`
          : "";
        out.why = c.options.filter((x) => !x.notDues).length === 1
          ? (c.evidence === "none" ? `${basis}, but only ${people(o)} owes ${o.near ? "close to" : "exactly"} ${money(t.amount)}.`
            : c.evidence === "answer" ? `You confirmed this is for ${people(o)}.`
            : `${basis}, and the amount fits ${people(o)}.`)
          : `${basis}. It could have been for others too, but they are covered by other transfers in every valid matching, which leaves ${people(o)}.`;
        if (amount) out.why = amount + " " + out.why;
        break;
      }
      case "doesNotMatter":
        out.why = `${basis}. It could be for ${orList(open.map(people))}, but the same people end up paid either way.`;
        break;
      case "needsQuestion": {
        const parts = open.slice(0, 6).map((o) => (o.notDues ? "not dues at all" : people(o) + (o.part ? " (part payment)" : o.near ? ` (${off(o)})` : "")));
        if (open.length > 6) parts.push(`${open.length - 6} more`);
        out.why = out.checked
          ? `${basis}. It could be for ${orList(parts)}, and the answer changes who is marked paid.`
          : `${basis}. It could be for ${orList(parts)}. This group is too large to check fully here, so it is treated as unclear.`;
        break;
      }
    }
  });

  mOut.forEach((out, mi) => {
    const m = members[mi];
    const from = [...new Set(payers[mi].map((p) => p.t))];
    const which = orList(from.slice(0, 4).map((t) => describeTransfer(transfers[t])).concat(from.length > 4 ? [`${from.length - 4} more`] : []));
    switch (out.label) {
      case "paid":
      case "partPaid":
        out.paidBy = from.length === 1 ? transfers[from[0]].id : null;
        out.why = payers[mi].some((p) => p.sharedPart)
          ? `The shared payment falls short of the combined dues. This member’s share is unknown.`
          : out.label === "partPaid" ? `Part paid by ${which}, less than the ${money(m.due)} owed.`
          : from.length === 1 ? `Paid by ${which}.` : `Paid in every valid matching, by ${which}.`;
        break;
      case "unpaid":
        out.why = misfit.has(mi)
          ? `Named by ${describeTransfer(transfers[misfit.get(mi)!])}, but that amount does not fit the ${money(m.due)} owed.`
          : `No transfer in this batch can be for ${m.name}.`;
        break;
      case "conflict":
        out.why = "Named by transfers that cannot all be dues. See the flagged transfers.";
        break;
      case "depends":
        out.why = `Paid in some valid matchings and not in others. It turns on ${which}.`;
        break;
    }
  });
}

// ---------------------------------------------------------------------------
// A second opinion. The groups are packaged with member INDEXES only (no names,
// no amounts) so an independent solver can re-prove the labels without seeing
// personal data. convex/daytona.ts sends these to CP-SAT.

export type SolverJob = {
  conflict: boolean;
  members: (MemberLabel | null)[]; // the label this engine gave, null if it could not finish
  transfers: { options: number[][]; part: boolean[]; expect: (boolean | null)[]; a: number }[];
};
/** What the independent solver reports for one group. `b` is the valid ledger that differs most from Ledger A. */
export type SolverSaid = { conflict: boolean; possible: boolean[][]; labels: string[]; b: number[]; differ: number };

/** The groups worth an exact second opinion, in a stable order, with what this engine claimed. */
export function solverJobs(solution: Solution) {
  const transferAt = new Map(solution.transfers.map((t) => [t.transferId, t]));
  const memberAt = new Map(solution.members.map((m) => [m.memberId, m]));
  return solution.groups.map((group) => {
    const ids: string[] = [];
    const local = new Map<string, number>();
    const rows = group.transferIds.map((id) => transferAt.get(id)!);
    const transfers = rows.map((t) => ({
      options: t.options.map((o) => o.memberIds.map((id) => {
        if (!local.has(id)) { local.set(id, ids.length); ids.push(id); }
        return local.get(id)!;
      })),
      part: t.options.map((o) => o.part),
      expect: t.options.map((o) => o.possible),
      a: t.ledgerA ?? -1,
    }));
    const members = ids.map((id) => { const m = memberAt.get(id)!; return m.checked && m.label !== "conflict" ? m.label : null; });
    const job: SolverJob = { conflict: group.conflict, members, transfers };
    return { group, rows, ids, job };
  });
}

/** Every fact on which this engine and the independent solver differ. Empty means they agree. */
export function disagreements(jobs: SolverJob[], said: SolverSaid[]): string[] {
  const out: string[] = [];
  jobs.forEach((job, i) => {
    const s = said[i];
    if (!s) return void out.push(`Group ${i + 1}: the solver gave no answer.`);
    if (job.conflict !== s.conflict) out.push(`Group ${i + 1}: engine says ${job.conflict ? "no" : "a"} valid ledger exists, solver says the opposite.`);
    if (job.conflict || s.conflict) return;
    job.transfers.forEach((t, k) => t.expect.forEach((e, o) => {
      if (e !== null && e !== s.possible[k]?.[o]) out.push(`Group ${i + 1}, transfer ${k + 1}, option ${o + 1}: engine ${e}, solver ${s.possible[k]?.[o]}.`);
    }));
    job.members.forEach((label, k) => {
      if (label !== null && label !== s.labels[k]) out.push(`Group ${i + 1}, member ${k + 1}: engine ${label}, solver ${s.labels[k]}.`);
    });
  });
  return out;
}
