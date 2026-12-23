import { describe, expect, it } from "vitest";
import { solve, type Assumptions } from "../convex/matching";
import { demoMembers, demoTransfers } from "../shared/demoBatch";

const on: Assumptions = { everyTransferIsDues: true, paidInFull: true };
const count = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length;

describe("the demo batch tells the story the home page promises", () => {
  const sol = solve({ members: demoMembers, transfers: demoTransfers, assumptions: on });
  it("prints its numbers", () => {
    const t: Record<string, number> = {}, m: Record<string, number> = {};
    sol.transfers.forEach((x) => (t[x.label] = (t[x.label] ?? 0) + 1));
    sol.members.forEach((x) => (m[x.label] = (m[x.label] ?? 0) + 1));
    console.log(JSON.stringify({ transfers: t, members: m, groups: sol.groups.map((g) => [g.transferIds.length, g.ledgers]), stats: sol.stats, question: sol.question }, null, 1));
    for (const x of sol.transfers) if (x.label !== "placed") console.log(x.transferId, x.label, "-", x.why);
    for (const x of sol.members) if (x.label !== "paid") console.log(x.memberId, x.label, "-", x.why);
  });
  it("has 42 transfers: 35 placed, 2 that do not matter, 4 that need a question, 1 that fits no one", () => {
    expect(sol.transfers).toHaveLength(42);
    expect(count(sol.transfers, (t) => t.label === "placed")).toBe(35);
    expect(count(sol.transfers, (t) => t.label === "doesNotMatter")).toBe(2);
    expect(count(sol.transfers, (t) => t.label === "needsQuestion")).toBe(4);
    expect(count(sol.transfers, (t) => t.label === "fitsNoOne")).toBe(1);
  });
  it("shows two ledgers that differ on three members", () => {
    expect(count(sol.members, (m) => m.ledgerA !== m.ledgerB)).toBe(3);
    expect(count(sol.members, (m) => m.label === "depends")).toBe(3);
  });
  it("matches the two families and the outstanding dues shown on the home page", () => {
    const question = sol.question!;
    expect(demoTransfers.find((t) => t.id === question.transferId)).toMatchObject({
      date: "2026-11-02", reference: "GARCIA", amount: 10500,
    });
    const garcias = demoMembers.filter((member) => member.name.endsWith(" Garcia"));
    for (const [street, dues, unpaid] of [
      ["Mill Road", [3500, 3500, 3500], ["Diego Garcia"]],
      ["Elm Street", [7000, 3500], ["Sofia Garcia", "Mateo Garcia"]],
    ] as const) {
      const family = garcias.filter((m) => m.household === `Garcia (${street})`);
      expect(family.map((m) => m.due)).toEqual(dues);
      const memberIds = family.map((m) => m.id);
      expect(question.options.map((o) => new Set(o.memberIds))).toContainEqual(new Set(memberIds));
      const after = solve({
        members: demoMembers, transfers: demoTransfers, assumptions: on,
        answers: [{ kind: "confirm", transferId: question.transferId, memberIds }],
      });
      const owing = after.members.filter((m) => m.label === "unpaid").map((m) => m.memberId);
      expect(garcias.filter((m) => owing.includes(m.id)).map((m) => m.name)).toEqual(unpaid);
    }
  });
  it("settles all four unclear transfers with one answer, whichever answer is given", () => {
    const q = sol.question!;
    expect(q.unclearTransfers).toBe(4);
    for (const option of q.options) {
      const after = solve({
        members: demoMembers, transfers: demoTransfers, assumptions: on,
        answers: [{ kind: "confirm", transferId: q.transferId, memberIds: option.memberIds }],
      });
      expect(count(after.transfers, (t) => t.label === "needsQuestion")).toBe(0);
      expect(count(after.members, (m) => m.label === "depends")).toBe(0);
    }
  });
  it("turns two matches made by elimination into questions when not every transfer is dues", () => {
    const loose = solve({ members: demoMembers, transfers: demoTransfers, assumptions: { ...on, everyTransferIsDues: false } });
    expect(count(loose.transfers, (t) => t.label === "needsQuestion")).toBe(6);
    expect(count(loose.members, (m) => m.label === "depends")).toBe(6);
  });
  it("fits the short payment once part payments are allowed", () => {
    const loose = solve({ members: demoMembers, transfers: demoTransfers, assumptions: { ...on, paidInFull: false } });
    expect(count(loose.transfers, (t) => t.label === "fitsNoOne")).toBe(0);
    expect(count(loose.members, (m) => m.label === "partPaid")).toBeGreaterThanOrEqual(1);
  });
  it("solves in a few milliseconds", () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) solve({ members: demoMembers, transfers: demoTransfers, assumptions: on });
    expect((performance.now() - t0) / 20).toBeLessThan(50);
  });
});
