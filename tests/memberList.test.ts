import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const members = Array.from({ length: 12 }, (_, i) => ({
  code: `J${i + 1}`, name: `Member ${i + 1}`, household: `Family ${Math.floor(i / 2)}`, due: 1000 + i,
}));
const payment = { date: "2026-10-01", amount: 1000, sender: "Member", reference: "J1" };

async function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  const owner = t.withIdentity({ subject: "owner" });
  const group = (name: string) => t.run((ctx) => ctx.db.insert("orgs", {
    name, ownerName: "Jamie", ownerSubject: "owner",
  }));
  const orgId = await group("October Club");
  const upload = { orgId, name: "Club dues", period: "October", transfers: [payment] };
  const batchId = await owner.mutation(api.batches.createFromUpload, { ...upload, members });
  const next = { ...upload, period: "November", transfers: [
    { ...payment, date: "2026-11-01", amount: 1001, reference: "J2" },
  ] };
  return { t, owner, group, source: { orgId, batchId }, next };
}

describe("reusing a member list", () => {
  it("previews only ten member rows and totals the entire list", async () => {
    const { owner, source } = await setup();
    expect(await owner.query(api.batches.memberList, source)).toEqual({
      count: 12, totalDue: 12066, preview: members.slice(0, 10).map((m, i) => ({ ...m, owed: i ? m.due : 0 })),
      carry: { members: 11, total: 11066, unclear: 0 },
    });
  });

  it("copies every member, recalculates payments and survives deletion of the source", async () => {
    const { owner, source, next } = await setup();
    const original = (await owner.query(api.batches.board, { batchId: source.batchId }))!;
    await owner.mutation(api.answers.give, {
      batchId: source.batchId, transferId: original.transfers[0]._id, kind: "confirm",
      memberIds: [original.members[0]._id], note: "October payment",
    });
    const batchId = await owner.mutation(api.batches.createFromUpload, { ...next, sourceBatchId: source.batchId });
    await owner.mutation(api.batches.remove, { batchId: source.batchId });
    const copy = (await owner.query(api.batches.board, { batchId }))!;
    expect(copy.batch.rosterId).not.toBe(original.batch.rosterId);
    expect(copy.batch.period).toBe("November");
    expect(copy.members.map(({ name, code, household, due }) => ({ name, code, household, due }))).toEqual(members);
    expect(copy.members.map((m) => m._id)).not.toEqual(original.members.map((m) => m._id));
    expect(copy.members.filter((m) => m.mark?.label === "paid").map((m) => m.code)).toEqual(["J2"]);
    expect(copy.answers).toEqual([]);
    expect(copy.reports).toEqual([]);
    expect(copy.transfers).toHaveLength(1);
    expect(copy.transfers[0]).toMatchObject(next.transfers[0]);
  });

  it("rejects other owners and unrelated groups even with a valid source identifier", async () => {
    const { t, owner, group, source, next } = await setup();
    const other = t.withIdentity({ subject: "other" });
    const orgId = await group("Other club");
    expect(await t.query(api.batches.memberList, source)).toBeNull();
    expect(await other.query(api.batches.memberList, source)).toBeNull();
    await expect(other.mutation(api.batches.createFromUpload, { ...next, sourceBatchId: source.batchId })).rejects.toThrow(/treasurer/);
    expect(await owner.query(api.batches.memberList, { ...source, orgId })).toBeNull();
    await expect(owner.mutation(api.batches.createFromUpload, { ...next, orgId, sourceBatchId: source.batchId })).rejects.toThrow(/unavailable/);
  });

  it("rejects a batch removed after preview and never switches to another list", async () => {
    const { owner, source, next } = await setup();
    expect(await owner.query(api.batches.memberList, source)).not.toBeNull();
    await owner.mutation(api.batches.remove, { batchId: source.batchId });
    expect(await owner.query(api.batches.memberList, source)).toBeNull();
    await expect(owner.mutation(api.batches.createFromUpload, { ...next, sourceBatchId: source.batchId })).rejects.toThrow(/unavailable/);
    expect((await owner.query(api.orgs.mine))?.[0].batches).toHaveLength(0);
  });

  it("rejects a missing member or a roster owned by a different group", async () => {
    const { t, owner, group, source, next } = await setup();
    const { batch, members: roster } = (await owner.query(api.batches.board, { batchId: source.batchId }))!;
    const reuse = { ...next, sourceBatchId: source.batchId };
    const other = await group("Other club");
    await t.run((ctx) => ctx.db.patch("rosters", batch.rosterId, { orgId: other }));
    expect(await owner.query(api.batches.memberList, source)).toBeNull();
    await expect(owner.mutation(api.batches.createFromUpload, reuse)).rejects.toThrow(/unavailable/);
    await t.run(async (ctx) => {
      await ctx.db.patch("rosters", batch.rosterId, { orgId: source.orgId });
      await ctx.db.delete("members", roster[0]._id);
    });
    expect(await owner.query(api.batches.memberList, source)).toBeNull();
    await expect(owner.mutation(api.batches.createFromUpload, reuse)).rejects.toThrow(/unavailable/);
  });

  it("requires exactly one list and new usable transfers", async () => {
    const { owner, source, next } = await setup();
    const reuse = { ...next, sourceBatchId: source.batchId };
    await expect(owner.mutation(api.batches.createFromUpload, next)).rejects.toThrow(/one member list/);
    await expect(owner.mutation(api.batches.createFromUpload, { ...reuse, members })).rejects.toThrow(/one member list/);
    await expect(owner.mutation(api.batches.createFromUpload, { ...reuse, transfers: [] })).rejects.toThrow(/one row/);
    await expect(owner.mutation(api.batches.createFromUpload, { ...reuse, transfers: [{ ...payment, amount: 0 }] })).rejects.toThrow(/No usable rows/);
  });
});
