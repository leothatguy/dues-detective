import { describe, expect, it } from "vitest";
import { solve, type Member, type Solution } from "../convex/matching";
import { nearBatch, randomBatch } from "./random";

/** Labels by definition: try every combination of options and keep the valid ones. */
function bruteForce(members: Member[], sol: Solution) {
  const rows = sol.transfers.filter((t) => t.options.length > 0);
  const valid: number[][] = [];
  const choice: number[] = [];
  const used = new Set<string>();
  const walk = (i: number) => {
    if (i === rows.length) { valid.push([...choice]); return; }
    rows[i].options.forEach((o, j) => {
      if (o.memberIds.some((id) => used.has(id))) return;
      o.memberIds.forEach((id) => used.add(id));
      choice.push(j);
      walk(i + 1);
      choice.pop();
      o.memberIds.forEach((id) => used.delete(id));
    });
  };
  walk(0);
  const seen = new Map<string, Set<string>>(members.map((m) => [m.id, new Set<string>()]));
  const possible = rows.map((t) => t.options.map(() => false));
  for (const v of valid) {
    const status = new Map<string, string>(members.map((m) => [m.id, "unpaid"]));
    v.forEach((j, i) => {
      possible[i][j] = true;
      rows[i].options[j].memberIds.forEach((id) => status.set(id, rows[i].options[j].part ? "partPaid" : "paid"));
    });
    status.forEach((s, id) => seen.get(id)!.add(s));
  }
  // The outcome of a matching: who is paid, part paid or unpaid.
  const outcome = (v: number[]) => {
    const status = new Map<string, string>(members.map((m) => [m.id, "unpaid"]));
    v.forEach((j, i) => rows[i].options[j].memberIds.forEach((id) => status.set(id, rows[i].options[j].part ? "partPaid" : "paid")));
    return members.map((m) => status.get(m.id)).join(",");
  };
  // A transfer matters when its answer changes which outcomes remain possible.
  const matters = rows.map((_, i) => {
    const byAnswer = new Map<number, Set<string>>();
    for (const v of valid) byAnswer.set(v[i], (byAnswer.get(v[i]) ?? new Set<string>()).add(outcome(v)));
    const sets = [...byAnswer.values()].map((x) => [...x].sort().join("|"));
    return new Set(sets).size > 1;
  });
  return { rows, valid, seen, possible, matters };
}

function check(seed: number, enumerationCap: number | undefined, batch = randomBatch(seed)) {
  const sol = solve({ ...batch, enumerationCap });
  const { rows, valid, seen, possible, matters } = bruteForce(batch.members, sol);
  const inPlay = new Set(rows.flatMap((t) => t.options.flatMap((o) => o.memberIds)));
  const conflictMembers = new Set<string>();

  // Brute force works on the whole batch; the engine works group by group.
  // A group with no valid matching is a conflict and is reported apart.
  const conflictGroups = new Set(sol.groups.filter((g) => g.conflict).map((g) => g.id));
  rows.forEach((t) => {
    if (t.group !== null && conflictGroups.has(t.group)) t.options.forEach((o) => o.memberIds.forEach((id) => conflictMembers.add(id)));
  });
  if (conflictGroups.size) {
    expect(valid.length, `seed ${seed}: a conflict group means no valid matching overall`).toBe(0);
    return sol;
  }
  expect(valid.length, `seed ${seed}: no conflict reported, so a matching must exist`).toBeGreaterThan(0);

  rows.forEach((t, i) => {
    t.options.forEach((o, j) => expect(o.possible, `seed ${seed} ${t.transferId} option ${j}`).toBe(possible[i][j]));
    const open = t.options.filter((_, j) => possible[i][j]);
    const want =
      open.length === 1 ? (open[0].memberIds.length ? "placed" : "notDues")
      : open.some((o) => !o.memberIds.length) ? "needsQuestion"
      : matters[i] ? "needsQuestion" : "doesNotMatter";
    if (enumerationCap === 0 && want === "doesNotMatter") {
      // Without the full list the engine may only err on the side of asking.
      expect(["doesNotMatter", "needsQuestion"], `seed ${seed} ${t.transferId}`).toContain(t.label);
    } else {
      expect(t.label, `seed ${seed} ${t.transferId}`).toBe(want);
    }
  });
  for (const m of sol.members) {
    const s = [...seen.get(m.memberId)!];
    const want = !inPlay.has(m.memberId) ? "unpaid" : s.length === 1 ? s[0] : "depends";
    expect(m.label, `seed ${seed} ${m.memberId}`).toBe(want);
    // Never "paid, certain" while a valid matching leaves them unpaid.
    if (m.label === "paid") expect(s).toEqual(["paid"]);
  }

  // The question must be the best one: no other transfer guarantees more.
  const undecided = sol.members.filter((m) => m.label === "depends").map((m) => m.memberId);
  const settledBy = (ti: number, j: number) => {
    const sub = valid.filter((v) => v[ti] === j);
    return undecided.filter((id) => {
      const st = new Set(sub.map((v) => {
        let s = "unpaid";
        v.forEach((jj, ii) => { if (rows[ii].options[jj].memberIds.includes(id)) s = rows[ii].options[jj].part ? "partPaid" : "paid"; });
        return s;
      }));
      return st.size === 1;
    }).length;
  };
  if (enumerationCap === undefined) {
    for (const q of sol.questions) {
      const group = sol.groups.find((g) => g.id === q.group)!;
      const groupMembers = new Set(rows.filter((t) => t.group === q.group).flatMap((t) => t.options.flatMap((o) => o.memberIds)));
      const inGroup = undecided.filter((id) => groupMembers.has(id)).length;
      const others = undecided.length - inGroup;
      let best = -1;
      rows.forEach((t, ti) => {
        if (t.group !== q.group || t.label !== "needsQuestion") return;
        const worst = Math.min(...t.options.map((_, j) => (possible[ti][j] ? settledBy(ti, j) - 0 : Infinity)));
        best = Math.max(best, worst);
      });
      // settledBy counts over the whole batch; members of other groups never settle.
      expect(q.settlesAtLeast, `seed ${seed} question in group ${group.id}`).toBe(best);
      expect(q.settlesAtLeast).toBeLessThanOrEqual(inGroup);
      expect(others).toBeGreaterThanOrEqual(0);
    }
  }
  return sol;
}

describe("matching engine against brute force", () => {
  it("gives the same labels as checking every matching, on 400 random small batches", () => {
    for (let seed = 1; seed <= 400; seed++) check(seed, undefined);
  });
  it("gives the same labels when it must prove each fact separately (no listing)", () => {
    for (let seed = 1; seed <= 400; seed++) check(seed, 0);
  });
  it("covers the interesting cases, not only easy ones", () => {
    const tally: Record<string, number> = {};
    for (let seed = 1; seed <= 400; seed++) {
      const sol = solve(randomBatch(seed));
      for (const t of sol.transfers) tally[t.label] = (tally[t.label] ?? 0) + 1;
      for (const m of sol.members) tally["member:" + m.label] = (tally["member:" + m.label] ?? 0) + 1;
    }
    for (const label of ["placed", "doesNotMatter", "needsQuestion", "notDues", "fitsNoOne", "conflict", "member:depends", "member:partPaid"]) {
      expect(tally[label] ?? 0, label).toBeGreaterThan(5);
    }
  });
});

describe("an allowed difference between the amount and the dues", () => {
  const dues = (members: Member[], ids: string[]) => ids.reduce((sum, id) => sum + members.find((m) => m.id === id)!.due, 0);

  it("gives the same labels as checking every matching, on 400 random batches, listed and proved", () => {
    for (let seed = 1; seed <= 400; seed++) {
      check(seed, undefined, nearBatch(seed));
      check(seed, 0, nearBatch(seed));
    }
  });

  it("only offers a near match when nothing fits exactly, and never changes a transfer that does", () => {
    let near = 0, placed = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const batch = nearBatch(seed);
      const strict = solve({ ...batch, assumptions: { ...batch.assumptions, tolerance: undefined } });
      const loose = solve(batch);
      const answered = new Set(batch.answers.map((a) => a.transferId));
      batch.transfers.forEach((t, i) => {
        const before = strict.transfers[i].options, after = loose.transfers[i].options;
        const whole = (o: (typeof after)[number]) => o.memberIds.length > 0 && !o.part;
        const relies = after.some((o) => o.near !== undefined);
        for (const o of after.filter(whole)) {
          const short = dues(batch.members, o.memberIds) - t.amount;
          expect(Math.abs(short), `seed ${seed} ${t.id}`).toBeLessThanOrEqual(100);
          expect(o.near, `seed ${seed} ${t.id}`).toBe(short || undefined);
        }
        // A part payment is one that falls short by more than the difference in use.
        for (const o of after.filter((x) => x.part)) expect(dues(batch.members, o.memberIds) - t.amount).toBeGreaterThan(relies ? 100 : 0);
        if (before.some(whole)) {
          // Whether an option is still possible may change with the other transfers. The list may not.
          const listed = (options: typeof after) => options.map(({ memberIds, part }) => ({ memberIds, part }));
          expect(listed(after), `seed ${seed} ${t.id}`).toEqual(listed(before));
          expect(relies).toBe(false);
        }
        if (relies) near++;
        if (relies && loose.transfers[i].label === "placed") placed++;

        // With a blank reference the options are, by definition, every household
        // subset within the difference. Rebuild that list without the engine.
        if (t.reference !== "" || answered.has(t.id)) return;
        const homes = new Map<string, Member[]>();
        batch.members.forEach((m, k) => homes.set(m.household || "solo" + k, [...homes.get(m.household || "solo" + k) ?? [], m]));
        const fits = (slack: number) => [...homes.values()].flatMap((home) =>
          Array.from({ length: (1 << home.length) - 1 }, (_, mask) => home.filter((_, b) => (mask + 1) & (1 << b)))
            .filter((set) => Math.abs(set.reduce((sum, m) => sum + m.due, 0) - t.amount) <= slack)
            .map((set) => set.map((m) => m.id).sort().join("+")));
        const want = fits(0).length ? fits(0) : fits(100);
        expect(after.filter(whole).map((o) => [...o.memberIds].sort().join("+")).sort(), `seed ${seed} ${t.id}`).toEqual(want.sort());
      });
    }
    expect(near).toBeGreaterThan(40);
    expect(placed).toBeGreaterThan(10);
  });

  const club: Member[] = [
    { id: "a", code: "M1", name: "Ada Obi", household: "Obi", due: 3500 },
    { id: "b", code: "M2", name: "Ben Obi", household: "Obi", due: 3500 },
    { id: "c", code: "M3", name: "Cy Vale", household: "", due: 3600 },
  ];
  const pay = (reference: string, amount: number, id = "x") => ({ id, date: "2026-03-01", amount, sender: "", reference });
  const allow = (tolerance?: number) => ({ everyTransferIsDues: true, paidInFull: true, tolerance });

  it("counts a payment short by a bank fee as paid, and says so", () => {
    const strict = solve({ members: club, transfers: [pay("ADA OBI", 3450)], assumptions: allow() });
    expect(strict.transfers[0].label).toBe("fitsNoOne");
    const sol = solve({ members: club, transfers: [pay("ADA OBI", 3450)], assumptions: allow(50) });
    expect(sol.transfers[0]).toMatchObject({ label: "placed", options: [{ memberIds: ["a"], part: false, near: 50 }] });
    expect(sol.transfers[0].why).toContain("34.50 is 0.50 under the 35.00 owed, inside the difference you allow.");
    expect(sol.members[0].label).toBe("paid");
    const over = solve({ members: club, transfers: [pay("ADA OBI", 3549)], assumptions: allow(50) });
    expect(over.transfers[0]).toMatchObject({ label: "placed", options: [{ near: -49 }] });
    expect(over.transfers[0].why).toContain("0.49 over");
    const tooFar = solve({ members: club, transfers: [pay("ADA OBI", 3449)], assumptions: allow(50) });
    expect(tooFar.transfers[0].label).toBe("fitsNoOne");
    expect(tooFar.transfers[0].why).toContain("not 34.49");
    expect(solve({ members: club, transfers: [pay("", 3300)], assumptions: allow(50) }).transfers[0].why).toContain("within 0.50 of 33.00");
  });

  it("keeps the exact match when another member is only close", () => {
    const sol = solve({ members: club, transfers: [pay("", 3600)], assumptions: allow(100) });
    expect(sol.transfers[0].options).toEqual([{ memberIds: ["c"], part: false, possible: true }]);
    // 35.50 fits nobody exactly, so both dues within 1.00 are offered and a person decides.
    const close = solve({ members: club, transfers: [pay("", 3550)], assumptions: allow(100) });
    expect(close.transfers[0].label).toBe("needsQuestion");
    expect(close.question?.options.map((o) => [o.memberIds.join(), o.near])).toEqual([["a", -50], ["b", -50], ["c", 50]]);
    expect(close.transfers[0].why).toContain("Ada Obi (0.50 over)");
  });

  it("applies to a family payment, a confirmed match and a part payment", () => {
    const family = solve({ members: club, transfers: [pay("OBI", 6940)], assumptions: allow(100) });
    expect(family.transfers[0]).toMatchObject({ label: "placed", options: [{ memberIds: ["a", "b"], near: 60 }] });
    const confirm = (amount: number, tolerance?: number) => solve({
      members: club, transfers: [pay("", amount)], assumptions: allow(tolerance),
      answers: [{ kind: "confirm", transferId: "x", memberIds: ["c"] }],
    });
    expect(confirm(3520, 100).members[2].label).toBe("paid");
    expect(confirm(3520, 100).transfers[0].options[0]).toMatchObject({ part: false, near: 80 });
    expect(confirm(3520).members[2].label).toBe("partPaid");
    expect(confirm(3400, 100).members[2].label).toBe("partPaid");
    // With part payments allowed, a shortfall inside the difference is still a full payment.
    const loose = solve({ members: club, transfers: [pay("CY VALE", 3550)], assumptions: { ...allow(100), paidInFull: false } });
    expect(loose.transfers[0].options).toEqual([{ memberIds: ["c"], part: false, possible: true, near: 50 }]);
    const part = solve({ members: club, transfers: [pay("CY VALE", 2000)], assumptions: { ...allow(100), paidInFull: false } });
    expect(part.transfers[0].options).toEqual([{ memberIds: ["c"], part: true, possible: true }]);
  });
});

describe("worked examples", () => {
  const members: Member[] = [
    { id: "chidi", code: "M01", name: "Chidi Okafor", household: "Okafor A", due: 7000 },
    { id: "tobiO", code: "M02", name: "Tobi Okafor", household: "Okafor A", due: 3500 },
    { id: "sadeO", code: "M03", name: "Sade Okafor", household: "Okafor B", due: 3500 },
    { id: "kemiO", code: "M04", name: "Kemi Okafor", household: "Okafor B", due: 3500 },
    { id: "tundeO", code: "M05", name: "Tunde Okafor", household: "Okafor B", due: 3500 },
    { id: "tobiB", code: "M06", name: "Tobi Bello", household: "Bello", due: 3500 },
    { id: "sadeB", code: "M07", name: "Sade Bello", household: "Bello", due: 3500 },
  ];
  const transfers: Transfer[] = [
    { id: "t1", date: "2026-03-02", amount: 10500, sender: "", reference: "OKAFOR" },
    { id: "t2", date: "2026-03-03", amount: 3500, sender: "", reference: "TOBI" },
    { id: "t3", date: "2026-03-04", amount: 3500, sender: "", reference: "BELLO" },
    { id: "t4", date: "2026-03-05", amount: 3500, sender: "", reference: "SADE" },
  ];
  const on: Assumptions = { everyTransferIsDues: true, paidInFull: true };

  it("explains a short family payment against the combined dues without guessing individual shares", () => {
    const sol = solve({
      members, transfers: [{ ...transfers[0], amount: 6000 }], assumptions: on,
      answers: [{ kind: "confirm", transferId: "t1", memberIds: ["sadeO", "kemiO", "tundeO"] }],
    });
    expect(sol.transfers[0].why).toContain("60.00 towards 105.00");
    for (const member of sol.members.slice(2, 5)) expect(member.why).toContain("share is unknown");
  });

  it("finds exactly two ledgers that differ on three members, and one question settles all four transfers", () => {
    const sol = solve({ members, transfers, assumptions: on });
    expect(sol.groups).toHaveLength(1);
    expect(sol.groups[0].ledgers).toBe(2);
    expect(sol.groups[0].unclear).toBe(true);
    expect(sol.transfers.map((t) => t.label)).toEqual(["needsQuestion", "needsQuestion", "needsQuestion", "needsQuestion"]);
    const depends = sol.members.filter((m) => m.label === "depends").map((m) => m.memberId).sort();
    expect(depends).toEqual(["chidi", "kemiO", "tundeO"]);
    expect(sol.members.filter((m) => m.ledgerA !== m.ledgerB)).toHaveLength(3);
    expect(sol.question?.settlesAtLeast).toBe(3);
    expect(sol.question?.unclearTransfers).toBe(4);

    const q = sol.question!;
    const after = solve({
      members, transfers, assumptions: on,
      answers: [{ kind: "confirm", transferId: q.transferId, memberIds: q.options[0].memberIds }],
    });
    expect(after.transfers.every((t) => t.label === "placed")).toBe(true);
    expect(after.members.some((m) => m.label === "depends")).toBe(false);
    expect(after.question).toBeNull();
  });

  it("says a transfer does not matter when the same people are paid either way", () => {
    const twins: Member[] = [
      { id: "kofi", code: "M10", name: "Kofi Mensah", household: "Mensah", due: 3500 },
      { id: "ama", code: "M11", name: "Ama Mensah", household: "Mensah", due: 3500 },
    ];
    const sol = solve({
      members: twins, assumptions: on,
      transfers: [
        { id: "a", date: "2026-03-01", amount: 3500, sender: "", reference: "MENSAH" },
        { id: "b", date: "2026-03-08", amount: 3500, sender: "", reference: "MENSAH" },
      ],
    });
    expect(sol.transfers.map((t) => t.label)).toEqual(["doesNotMatter", "doesNotMatter"]);
    expect(sol.members.map((m) => m.label)).toEqual(["paid", "paid"]);
    expect(sol.question).toBeNull();
  });

  it("does not use the sender's name to decide", () => {
    const two: Member[] = [
      { id: "a", code: "M20", name: "Ngozi Eze", household: "", due: 7000 },
      { id: "b", code: "M21", name: "Uche Eze", household: "", due: 7000 },
    ];
    const sol = solve({
      members: two, assumptions: on,
      transfers: [{ id: "x", date: "2026-03-01", amount: 7000, sender: "UCHE EZE", reference: "EZE" }],
    });
    expect(sol.transfers[0].label).toBe("needsQuestion");
    // The sender is only a hint: it puts Uche first, it does not rule Ngozi out.
    expect(sol.transfers[0].options[0].memberIds).toEqual(["b"]);
  });

  it("turns a match made by elimination into a question when not every transfer is dues", () => {
    const two: Member[] = [
      { id: "a", code: "M30", name: "Femi Ade", household: "", due: 7000 },
      { id: "b", code: "M31", name: "Yemi Cole", household: "", due: 7000 },
    ];
    const batch = [
      { id: "x", date: "2026-03-01", amount: 7000, sender: "", reference: "M30" },
      { id: "y", date: "2026-03-02", amount: 7000, sender: "", reference: "" },
    ];
    const strict = solve({ members: two, transfers: batch, assumptions: on });
    expect(strict.transfers.map((t) => t.label)).toEqual(["placed", "placed"]);
    expect(strict.members.map((m) => m.label)).toEqual(["paid", "paid"]);
    const loose = solve({ members: two, transfers: batch, assumptions: { ...on, everyTransferIsDues: false } });
    expect(loose.transfers.map((t) => t.label)).toEqual(["placed", "needsQuestion"]);
    expect(loose.members.map((m) => m.label)).toEqual(["paid", "depends"]);
  });

  it("flags two payments that name the same member", () => {
    const one: Member[] = [{ id: "a", code: "M40", name: "Bola Ade", household: "", due: 7000 }];
    const sol = solve({
      members: one, assumptions: on,
      transfers: [
        { id: "x", date: "2026-03-01", amount: 7000, sender: "", reference: "BOLA ADE" },
        { id: "y", date: "2026-03-09", amount: 7000, sender: "", reference: "M40" },
      ],
    });
    expect(sol.transfers.map((t) => t.label)).toEqual(["conflict", "conflict"]);
    const fixed = solve({
      members: one, assumptions: on, answers: [{ kind: "notDues", transferId: "y" }],
      transfers: [
        { id: "x", date: "2026-03-01", amount: 7000, sender: "", reference: "BOLA ADE" },
        { id: "y", date: "2026-03-09", amount: 7000, sender: "", reference: "M40" },
      ],
    });
    expect(fixed.transfers.map((t) => t.label)).toEqual(["placed", "notDues"]);
  });

  it("treats a short payment as part paid only when the treasurer allows it", () => {
    const one: Member[] = [{ id: "a", code: "M50", name: "Ada Obi", household: "", due: 7000 }];
    const t = [{ id: "x", date: "2026-03-01", amount: 4000, sender: "", reference: "ADA OBI" }];
    expect(solve({ members: one, transfers: t, assumptions: on }).transfers[0].label).toBe("fitsNoOne");
    const loose = solve({ members: one, transfers: t, assumptions: { ...on, paidInFull: false } });
    expect(loose.transfers[0].label).toBe("placed");
    expect(loose.members[0].label).toBe("partPaid");
  });

  it("stays honest on a group too large to list", () => {
    const many: Member[] = Array.from({ length: 24 }, (_, i) => ({ id: "m" + i, code: "Z" + i, name: `Person${i} Family${i}`, household: "", due: 7000 }));
    const blanks: Transfer[] = Array.from({ length: 14 }, (_, i) => ({ id: "t" + i, date: "2026-03-10", amount: 7000, sender: "", reference: "" }));
    const sol = solve({ members: many, transfers: blanks, assumptions: on });
    expect(sol.groups[0].ledgers).toBeNull();
    expect(sol.stats.complete).toBe(true);
    expect(sol.transfers.every((t) => t.label === "needsQuestion")).toBe(true);
    expect(sol.members.every((m) => m.label === "depends")).toBe(true);
  });

  it("does not ask again about an answered transfer when the search runs out of budget", () => {
    const many: Member[] = Array.from({ length: 24 }, (_, i) => ({ id: "m" + i, code: "Z" + i, name: `Person${i} Family${i}`, household: "", due: 7000 }));
    const blanks: Transfer[] = Array.from({ length: 14 }, (_, i) => ({ id: "t" + i, date: "2026-03-10", amount: 7000, sender: "", reference: "" }));
    const first = { kind: "confirm" as const, transferId: "t0", memberIds: ["m0"] };
    const sol = solve({ members: many, transfers: blanks, assumptions: on, answers: [first], nodeBudget: 0 });
    // Nothing could be proved, so nothing is claimed, the answered transfer included.
    expect(sol.stats.complete).toBe(false);
    expect(sol.transfers.every((t) => t.label === "needsQuestion")).toBe(true);
    // The next question is a real one: another transfer, with more than one answer.
    expect(sol.question?.transferId).toBe("t1");
    expect(sol.questions.every((q) => q.options.length > 1)).toBe(true);

    // With every transfer answered there is nothing left to ask, even unproved.
    const all = blanks.map((t, i) => ({ kind: "confirm" as const, transferId: t.id, memberIds: ["m" + i] }));
    const done = solve({ members: many, transfers: blanks, assumptions: on, answers: all, nodeBudget: 0 });
    expect(done.question).toBeNull();
  });
});
