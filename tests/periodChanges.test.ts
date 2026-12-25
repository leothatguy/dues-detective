import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { reportSnapshot } from "../shared/collections";
import { amountInCents, newMembers, validDate } from "../shared/periodChanges";

const modules = import.meta.glob("../convex/**/*.ts");
const family = ["Ada", "Ben", "Chi", "Dele", "Emeka", "Fola", "Grace"].map((name, i) => ({
  name: name + " Okoro", code: "OK" + (i + 1), household: "Okoro", due: 3500,
}));
const first = { amount: 3500, date: "2026-11-01", reference: "OK1", sender: "Ada" };
const later = { amount: 10500, date: "2026-11-11", reference: "Okoro", sender: "C Okoro" };
async function club() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  rateLimiter.register(t);
  const owner = t.withIdentity({ subject: "owner" });
  const orgId = await t.run((ctx) => ctx.db.insert("orgs", { ownerSubject: "owner", ownerName: "Sam", name: "Lakes" }));
  const batchId = await owner.mutation(api.batches.createFromUpload, {
    orgId, name: "Lakes", period: "Nov", members: family, transfers: [first],
  });
  const read = async () => (await owner.query(api.batches.board, { batchId }))!;
  const pay = (version: number, receipt: typeof later, memberIds: Id<"members">[] = []) =>
    owner.mutation(api.batches.addPayment, { batchId, version, ...receipt, memberIds });
  return { owner, t, orgId, batchId, read, pay };
}

describe("updating a live dues period", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("DAYTONA_API_KEY", undefined);
    vi.stubEnv("COMPOSIO_API_KEY", undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("rejects another copy of the same dues period, including from a second tab", async () => {
    const { t, owner, orgId, batchId: sourceBatchId } = await club();
    await t.run((ctx) => ctx.db.patch("batches", sourceBatchId, { periodKey: undefined }));
    const copy = (period: string) => owner.mutation(api.batches.createFromUpload, {
      orgId, sourceBatchId, period, transfers: [], name: "Lakes", startEmpty: true,
    });
    await expect(copy("  nOv ")).rejects.toThrow(/already exists/);
    await expect(copy("   ")).rejects.toThrow(/period name/);
    const starts = await Promise.allSettled([copy("First   term"), copy("FIRST term")]);
    expect(starts.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("opens an empty period only when requested and accepts the first later payment", async () => {
    const { owner, orgId, batchId: sourceBatchId } = await club();
    const start = { orgId, sourceBatchId, name: "Lakes", period: "Dec", startEmpty: true };
    await expect(owner.mutation(api.batches.createFromUpload, { ...start, transfers: [first] })).rejects.toThrow(/either/);
    const batchId = await owner.mutation(api.batches.createFromUpload, { ...start, transfers: [] });
    const read = async () => (await owner.query(api.batches.board, { batchId }))!;
    expect(reportSnapshot(await read()).totals).toMatchObject({ unpaid: 7, collected: 0 });
    await owner.mutation(api.batches.addPayment, { ...first, batchId, version: 1, memberIds: [] });
    expect(reportSnapshot(await read()).totals).toMatchObject({ paid: 1, unpaid: 6, collected: 3500 });
  });

  it("adds three of the remaining six people in one payment without rewriting the first report", async () => {
    const { owner, batchId, read, pay } = await club();
    const start = await read();
    const reportId = await owner.mutation(api.reports.create, { batchId });
    expect(reportSnapshot(start).totals).toMatchObject({ paid: 1, unpaid: 6, collected: 3500 });
    await pay(1, later, start.members.slice(1, 4).map((m) => m._id));
    const after = await read();
    const { totals, balances } = reportSnapshot(after);
    expect(totals).toMatchObject({ paid: 4, unpaid: 3, collected: 14000 });
    expect(after.members.map((m) => balances.get(m._id))).toEqual([0, 0, 0, 0, 3500, 3500, 3500]);
    expect(after.transfers.map((t) => t.amount)).toEqual([3500, 10500]);
    expect((await owner.query(api.reports.get, { reportId }))?.totals.paid).toBe(1);
    expect(after.answers).toHaveLength(1);
    await owner.mutation(api.answers.undo, { answerId: after.answers[0]._id });
    const uncertain = reportSnapshot(await read());
    expect(uncertain.totals.undecided).toBe(6);
    expect(uncertain.balances.size).toBe(1);
  });

  it("asks about an unnamed family payment and never guesses the recipients", async () => {
    const { read, pay } = await club();
    await pay(1, later);
    const data = await read();
    expect(data.batch.question?.options).toHaveLength(20);
    expect(reportSnapshot(data).totals).toMatchObject({ paid: 1, undecided: 6 });
  });

  it("accepts three separate late payments for an older period", async () => {
    const { read, pay } = await club();
    for (const index of [2, 3, 4]) {
      await pay(index - 1, { ...first, reference: "OK" + index, date: "2026-12-03" });
    }
    expect(reportSnapshot(await read()).totals).toMatchObject({ paid: 4, unpaid: 3, collected: 14000 });
  });

  it.each(["OK2", "", "TRANSFER"])("holds the reminder after undoing a final instalment with reference %s", async (ref) => {
    const { read, pay, owner } = await club();
    const id = (await read()).members[1]._id;
    for (const version of [1, 2, 3]) {
      await pay(version, { ...first, sender: "Ben", date: "2026-11-0" + (version + 1), reference: version === 3 ? ref : "OK2", amount: version === 3 ? 1500 : 1000 }, [id]);
      const data = await read();
      const snapshot = reportSnapshot(data);
      expect(snapshot.balances.get(id)).toBe([2500, 1500, 0][version - 1]);
      expect(snapshot.totals.collected).toBe([4500, 5500, 7000][version - 1]);
      expect(data.transfers).toHaveLength(version + 1);
    }
    await expect(pay(4, later, [id])).rejects.toThrow(/already paid/);
    await owner.mutation(api.answers.undo, { answerId: (await read()).answers[0]._id });
    const data = await read();
    expect(data.members[1].mark?.label).toBe("partPaid");
    expect(data.members[1].mark?.confirmedTotal).toBe(2000);
    // The undone transfer is still bank evidence and holds the reminder.
    const report = reportSnapshot(data);
    expect(report.balances.has(id)).toBe(false);
    expect(report.reviewIds.has(id)).toBe(true);
    expect(report.totals.collected).toBe(5500);
    await owner.mutation(api.answers.give, { batchId: data.batch._id, transferId: data.transfers[3]._id, kind: "notDues", memberIds: [] });
    expect(reportSnapshot(await read()).balances.get(id)).toBe(1500);
  });

  it("requires confirmation of a previous automatic part payment before combining it", async () => {
    const { read, pay, owner, batchId } = await club();
    await owner.mutation(api.batches.setAssumptions, { batchId, assumptions: { everyTransferIsDues: true, paidInFull: false } });
    const prior = await pay(2, { ...later, reference: "OK3", amount: 2000 });
    const id = (await read()).members[2]._id;
    const rest = { ...later, reference: "OK3", amount: 1500 };
    await expect(pay(3, rest, [id])).rejects.toThrow(/earlier/);
    await owner.mutation(api.batches.addPayment, { ...rest, batchId, version: 3, memberIds: [id], confirmPrior: prior });
    expect(reportSnapshot(await read()).balances.get(id)).toBe(0);
  });

  it("adds a new family to this roster and the next copy, leaving old snapshots intact", async () => {
    const { batchId, owner, orgId, read } = await club();
    const reportId = await owner.mutation(api.reports.create, { batchId });
    const add = { batchId, version: 1, household: "  Doe ", members: [
      { name: "Ana Doe", code: "", due: 2700 }, { name: "Vic Doe", code: "M008", due: 3400 },
    ] };
    await owner.mutation(api.batches.addMembers, add);
    const next = await owner.mutation(api.batches.createFromUpload, {
      orgId, sourceBatchId: batchId, name: "New", period: "Dec", transfers: [first],
    });
    const copy = (await owner.query(api.batches.board, { batchId: next }))!;
    expect(copy.members.slice(7).map((m) => m.code)).toEqual(["M009", "M008"]);
    expect((await owner.query(api.reports.get, { reportId }))?.rows).toHaveLength(7);
    expect((await read()).members[7].household).toBe("Doe");
    await expect(owner.mutation(api.batches.addMembers, { ...add, version: 2 })).rejects.toThrow();
    expect((await read()).members).toHaveLength(9);
  });

  it("carries each clear unpaid balance into the next period and leaves unclear ones behind", async () => {
    const { owner, orgId, batchId, read, pay } = await club();
    const start = await read();
    await pay(1, { ...first, reference: "OK2", amount: 2000, date: "2026-11-05" }, [start.members[1]._id]);
    // Nobody is named by this transfer, so Chi to Grace are undecided: any one of them could have paid.
    await pay(2, { ...first, reference: "", date: "2026-11-06" });
    const list = await owner.query(api.batches.memberList, { orgId, batchId });
    expect(list).toMatchObject({ count: 7, totalDue: 24500, carry: { members: 1, total: 1500, unclear: 5 } });
    const next = (period: string, sourceBatchId: Id<"batches">, carry?: boolean) => owner.mutation(api.batches.createFromUpload, {
      orgId, sourceBatchId, name: "Lakes", period, startEmpty: true, transfers: [], carry,
    });
    const dec = (await owner.query(api.batches.board, { batchId: await next("Dec", batchId, true) }))!;
    expect(dec.batch.carriedFrom).toBe("Nov");
    expect(dec.members.map((m) => [m.due, m.carried])).toEqual([
      [3500, undefined], [5000, 1500], ...Array.from({ length: 5 }, () => [3500, undefined]),
    ]);
    // Ben pays the December dues only: the carried part stays owed.
    await owner.mutation(api.batches.addPayment, { ...first, batchId: dec.batch._id, version: 1, reference: "OK2", memberIds: [dec.members[1]._id] });
    const paid = (await owner.query(api.batches.board, { batchId: dec.batch._id }))!;
    expect(reportSnapshot(paid).balances.get(dec.members[1]._id)).toBe(1500);

    // A later copy starts again from each person's own dues, with or without the balance.
    const jan = (await owner.query(api.batches.board, { batchId: await next("Jan", dec.batch._id, true) }))!;
    expect(jan.batch.carriedFrom).toBe("Dec");
    expect(jan.members.slice(0, 3).map((m) => [m.due, m.carried])).toEqual([[7000, 3500], [5000, 1500], [7000, 3500]]);
    const plain = (await owner.query(api.batches.board, { batchId: await next("Feb", dec.batch._id) }))!;
    expect(plain.batch.carriedFrom).toBeUndefined();
    expect(plain.members.every((m) => m.due === 3500 && m.carried === undefined)).toBe(true);
    await expect(owner.mutation(api.batches.createFromUpload, {
      orgId, name: "Lakes", period: "Mar", members: family, startEmpty: true, transfers: [], carry: true,
    })).rejects.toThrow(/earlier period/);
  });

  it("rejects stale edits, accidental duplicates, invalid amounts and other owners", async () => {
    const { batchId, owner, pay, t, read } = await club();
    await expect(pay(1, { ...first, reference: " ok1 " })).rejects.toThrow(/identical/);
    await expect(pay(1, { ...first, amount: -35 })).rejects.toThrow();
    const args = { batchId, version: 1, ...later, memberIds: [] };
    await expect(t.withIdentity({ subject: "other" }).mutation(api.batches.addPayment, args)).rejects.toThrow(/access/);
    await expect(t.mutation(api.batches.addMembers, { batchId, version: 1, household: "New", members: [] })).rejects.toThrow(/access/);
    const id = (await read()).members[1]._id;
    await expect(pay(1, later, [id, id])).rejects.toThrow(/distinct/);
    await owner.mutation(api.batches.addPayment, args);
    await expect(owner.mutation(api.batches.addPayment, { ...args, distinctPayment: true })).rejects.toThrow(/changed/);
    expect((await read()).transfers).toHaveLength(2);
  });

  it("keeps a payment under review if a manual choice counts someone twice or leaves money unassigned", async () => {
    const { owner, batchId, pay, read } = await club();
    const transferId = await pay(1, later);
    const id = (await read()).members[1]._id;
    const answer = { batchId, transferId, kind: "confirm" as const };
    await expect(owner.mutation(api.answers.give, { ...answer, memberIds: [id, id, id] })).rejects.toThrow(/only once/);
    await expect(owner.mutation(api.answers.give, { ...answer, memberIds: [id] })).rejects.toThrow(/exceeds/);
    expect((await read()).answers).toHaveLength(0);
  });

  it("uses exact amounts and rejects impossible dates and duplicate codes", () => {
    expect(["1.1", "1,05", "0.01", "1.000", "£10", "-35", "0", "NaN"].map(amountInCents)).toEqual([110, 105, 1, 0, 0, 0, 0, 0]);
    expect(validDate("2026-02-29")).toBe(false);
    expect(newMembers(family, "A", [{ code: "ok1", name: "B", due: 500 }]).error).toBeTruthy();
  });
});
