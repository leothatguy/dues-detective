import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { collections } from "../shared/collections";
import { reminderMessage } from "../src/lib/reminders";

const modules = import.meta.glob("../convex/**/*.ts");
const member = { code: "M01", name: "Priya Patel", household: "", due: 7000 };
const payment = { amount: 4000, date: "2026-10-01", reference: "M01", sender: "" };
const ledger = {
  batch: { version: 2, solvedVersion: 2, complete: true },
  run: null,
  members: [{ ...member, _id: "p", mark: { checked: true, label: "partPaid", paidBy: "t" } }],
  transfers: [{ ...payment, _id: "t", mark: { label: "placed", checked: true } }],
};

describe("reminder balances", () => {
  it("uses a verified remaining balance in the message and never mentions a default period", () => {
    const { totals, balances, allowReminders } = collections(ledger);
    expect(totals).toMatchObject({ due: 7000, collected: 4000, outstanding: 3000, unresolved: 0, owing: 1 });
    expect(allowReminders).toBe(true);
    const draft = reminderMessage("Oak Club", "October", member.name, 7000, balances.get("p")!);
    expect(draft).toContain("Hi Priya Patel");
    expect(draft).toContain("Oak Club dues for October");
    expect(draft).toContain("40.00 of 70.00, leaving 30.00 outstanding");
    const unpaid = reminderMessage("Oak Club", "This period", member.name, 7000, 7000);
    expect(unpaid).toContain("70.00 outstanding");
    expect(unpaid).not.toMatch(/This period|0\.00 of|carried/);
    const carried = { amount: 3500, from: "September" };
    expect(reminderMessage("Oak Club", "October", member.name, 7000, 7000, carried)).toContain("That includes 35.00 carried over from September.");
    expect(reminderMessage("Oak Club", "October", member.name, 7000, 3000, carried)).not.toContain("carried");
  });

  it("pauses reminders on pending checks, stale results and current disagreements", () => {
    const disagreed = { batchVersion: 2, status: "disagreed" };
    expect(collections({ ...ledger, run: { ...disagreed, batchVersion: 1 } }).allowReminders).toBe(true);
    expect(collections({ ...ledger, batch: { ...ledger.batch, complete: false } }).allowReminders).toBe(false);
    for (const data of [{ ...ledger, batch: { ...ledger.batch, version: 3 } }, { ...ledger, run: disagreed }]) {
      const result = collections(data);
      expect(result.allowReminders).toBe(false);
      expect(result.balances.size).toBe(0);
      expect(result.totals.unresolved).toBe(7000);
    }
  });

  it("withholds balances for missing or ambiguous payment evidence", () => {
    for (const label of ["depends", "conflict", "partPaid", "unpaid"]) {
      const result = collections({
        ...ledger,
        members: [{ ...ledger.members[0], mark: { label, checked: label !== "unpaid" } }],
      });
      expect(result.balances.size).toBe(0);
      expect(result.totals.unresolved).toBe(7000);
    }
    for (const mark of [null, { checked: false, label: "placed" }, { checked: true, label: "doesNotMatter" }]) {
      expect(collections({ ...ledger, transfers: [{ ...ledger.transfers[0], mark }] }).balances.size).toBe(0);
    }
  });

  it.each(["M 01", "Priya Patel", "Patel"])("holds an unpaid member named in the unmatched reference %s", (reference) => {
    const result = collections({
      ...ledger, members: [{ ...ledger.members[0], mark: { checked: true, label: "unpaid" } }],
      transfers: [{ ...ledger.transfers[0], reference, mark: { label: "fitsNoOne", checked: true } }],
    });
    expect(result.balances.size).toBe(0);
    expect(result.totals).toMatchObject({ collected: 0, outstanding: 0, unresolved: 7000 });
  });
});

async function group() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  workflow.register(t);
  const owner = t.withIdentity({ subject: "owner" });
  const create = () => t.run((ctx) => ctx.db.insert("orgs", {
    name: "Oak Club", ownerName: "Lee", ownerSubject: "owner",
  }));
  const orgId = await create();
  const upload = { orgId, name: "Club dues", period: "October", transfers: [payment],
    members: [member, { ...member, code: "M02", household: "West" }] };
  const batchId = await owner.mutation(api.batches.createFromUpload, upload);
  return { owner, t, create, upload, args: { orgId, batchId } };
}

describe("group collection history", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubEnv("DAYTONA_API_KEY", undefined); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("protects history by owner and by group", async () => {
    const { owner, t, create, args } = await group();
    await expect(t.query(api.orgs.collection, args)).rejects.toThrow(/treasurer/);
    await expect(t.withIdentity({ subject: "other" }).query(api.orgs.collection, args)).rejects.toThrow(/treasurer/);
    expect(await owner.query(api.orgs.collection, { ...args, orgId: await create() })).toBeNull();
  });

  it("shows distinct records by name or code for each upload and follows corrections", async () => {
    const { owner, args, upload } = await group();
    const { batchId } = args;
    const read = (member?: string) => owner.query(api.orgs.collection, { ...args, member });
    const original = await read(" PATEL ");
    expect(original?.matchCount).toBe(2);
    expect(original?.rows.map((row) => row.balance)).toEqual([null, 7000]);
    expect((await read())?.rows).toEqual([]);
    expect((await read("M0"))?.matchCount).toBe(0);
    expect((await read(" m01 "))?.rows).toHaveLength(1);
    const next = await owner.mutation(api.batches.createFromUpload, {
      ...upload, period: "November", transfers: [{ ...payment, amount: 7000 }],
    });
    const current = await owner.query(api.orgs.collection, { ...args, batchId: next, member: "M01" });
    expect(current?.rows[0].balance).toBe(0);
    expect(current?.totals).toMatchObject({ paid: 1, collected: 7000, outstanding: 7000 });
    await owner.mutation(api.batches.setAssumptions, {
      batchId, assumptions: { paidInFull: false, everyTransferIsDues: true },
    });
    expect((await read("M01"))?.rows[0].balance).toBe(3000);
    expect((await read())?.totals).toMatchObject({ collected: 4000, outstanding: 10000, unresolved: 0 });
    expect(await owner.query(api.orgs.collection, { ...args, batchId: next, member: "M01" })).toEqual(current);
  });

  it("counts one confirmed shared part payment once, withholds the split and keeps a frozen report on undo", async () => {
    const { owner, args } = await group();
    const { batchId } = args;
    const board = (await owner.query(api.batches.board, { batchId }))!;
    const original = await owner.query(api.orgs.collection, args);
    await owner.mutation(api.answers.give, {
      batchId, kind: "confirm", transferId: board.transfers[0]._id, memberIds: board.members.map((m) => m._id),
    });
    const summary = await owner.query(api.orgs.collection, { ...args, member: "Priya" });
    expect(summary?.totals).toMatchObject({ due: 14000, collected: 4000, unresolved: 10000, outstanding: 0, reviewing: 2 });
    expect(summary?.rows.map((row) => row.balance)).toEqual([null, null]);
    const reportId = await owner.mutation(api.reports.create, { batchId });
    const answer = (await owner.query(api.batches.board, { batchId }))!.answers[0];
    await owner.mutation(api.answers.undo, { answerId: answer._id });
    expect(await owner.query(api.orgs.collection, args)).toEqual(original);
    expect((await owner.query(api.reports.get, { reportId }))?.totals).toMatchObject({ partPaid: 2, collected: 4000 });
  });
});
