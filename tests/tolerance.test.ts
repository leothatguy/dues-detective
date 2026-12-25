import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { reportSnapshot } from "../shared/collections";

const modules = import.meta.glob("../convex/**/*.ts");
const members = [
  { name: "Ada Okoro", code: "OK1", household: "Okoro", due: 3500 },
  { name: "Ben Okoro", code: "OK2", household: "Okoro", due: 3500 },
  { name: "Cy Vale", code: "V1", household: "", due: 5000 },
];
const row = (reference: string, amount: number, date = "2026-11-03") => ({ date, amount, sender: "", reference });
const on = { everyTransferIsDues: true, paidInFull: true };

async function club() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  rateLimiter.register(t);
  const owner = t.withIdentity({ subject: "owner" });
  const orgId = await t.run((ctx) => ctx.db.insert("orgs", { ownerSubject: "owner", ownerName: "Sam", name: "Lakes" }));
  const batchId = await owner.mutation(api.batches.createFromUpload, {
    orgId, name: "Lakes", period: "Nov", members, transfers: [row("OK1", 3450), row("OKORO", 3525, "2026-11-04")],
  });
  const read = async () => (await owner.query(api.batches.board, { batchId }))!;
  const allow = (tolerance?: number) => owner.mutation(api.batches.setAssumptions, { batchId, assumptions: { ...on, tolerance } });
  return { owner, batchId, read, allow };
}

describe("allowing a small difference for bank fees", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("DAYTONA_API_KEY", undefined);
    vi.stubEnv("COMPOSIO_API_KEY", undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("matches nothing until the treasurer allows it, then counts the money that arrived", async () => {
    const { read, allow } = await club();
    const strict = await read();
    expect(strict.transfers.map((t) => t.mark?.label)).toEqual(["fitsNoOne", "fitsNoOne"]);
    await allow(50);
    const data = await read();
    expect(data.batch.assumptions.tolerance).toBe(50);
    expect(data.transfers.map((t) => t.mark?.label)).toEqual(["placed", "placed"]);
    // The family reference fits Ada or Ben. Ada is taken by the first payment, which leaves Ben.
    expect(data.transfers.map((t) => t.mark?.options.map((o) => [o.near, o.possible]))).toEqual([[[50, true]], [[-25, true], [-25, false]]]);
    expect(data.members.map((m) => m.mark?.label)).toEqual(["paid", "paid", "unpaid"]);
    const { totals, progress, balances } = reportSnapshot(data);
    expect(totals).toMatchObject({ paid: 2, unpaid: 1, collected: 6975 });
    expect(progress).toMatchObject({ due: 12000, collected: 6975, outstanding: 5000, difference: 25 });
    expect(data.members.map((m) => balances.get(m._id))).toEqual([0, 0, 5000]);
    // Taking the allowance away returns both payments to the treasurer.
    await allow(0);
    const back = await read();
    expect(back.batch.assumptions.tolerance).toBeUndefined();
    expect(back.transfers.map((t) => t.mark?.label)).toEqual(["fitsNoOne", "fitsNoOne"]);
  });

  it("uses the same allowance when a payment is confirmed or recorded by hand", async () => {
    const { owner, batchId, read, allow } = await club();
    const start = await read();
    const cy = start.members[2]._id;
    const hand = { batchId, ...row("", 5040, "2026-11-09"), memberIds: [cy] };
    await expect(owner.mutation(api.batches.addPayment, { ...hand, version: 1 })).rejects.toThrow(/full dues/);
    await allow(50);
    const confirm = { batchId, transferId: start.transfers[1]._id, kind: "confirm" as const };
    await expect(owner.mutation(api.answers.give, { ...confirm, memberIds: [start.members[1]._id] })).resolves.toBe(3);
    expect((await read()).transfers[1].mark).toMatchObject({ label: "placed", evidence: "answer", options: [{ part: false, near: -25 }] });
    await expect(owner.mutation(api.batches.addPayment, { ...hand, amount: 5051, version: 3 })).rejects.toThrow(/full dues/);
    await owner.mutation(api.batches.addPayment, { ...hand, version: 3 });
    const data = await read();
    expect(data.members.map((m) => m.mark?.label)).toEqual(["paid", "paid", "paid"]);
    expect(reportSnapshot(data).progress).toMatchObject({ collected: 3450 + 3525 + 5040, outstanding: 0, difference: -15 });
  });

  it("rejects an allowance that is negative, fractional or absurd", async () => {
    const { allow, read } = await club();
    for (const bad of [-1, 0.5, 1_000_001]) await expect(allow(bad)).rejects.toThrow(/allowed difference/);
    expect((await read()).batch.version).toBe(1);
  });
});
