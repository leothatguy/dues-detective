import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { reportSnapshot } from "../shared/collections";
import { bankImport } from "../shared/periodChanges";

const modules = import.meta.glob("../convex/**/*.ts");
const family = ["Ada", "Ben", "Chi", "Dele"].map((name, i) => ({
  name: name + " Okoro", code: "OK" + (i + 1), household: "Okoro", due: 3500,
}));
const row = (reference: string, date = "2026-11-03", amount = 3500, sender = "") => ({ date, amount, sender, reference });
const week1 = [row("OK1", "2026-11-01"), row("OK2", "2026-11-02")];

async function club() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  rateLimiter.register(t);
  const owner = t.withIdentity({ subject: "owner" });
  const orgId = await t.run((ctx) => ctx.db.insert("orgs", { ownerSubject: "owner", ownerName: "Sam", name: "Lakes" }));
  const batchId = await owner.mutation(api.batches.createFromUpload, {
    orgId, name: "Lakes", period: "Nov", members: family, transfers: week1,
  });
  const read = async () => (await owner.query(api.batches.board, { batchId }))!;
  const add = (version: number, rows: ReturnType<typeof row>[], separate: number[] = []) =>
    owner.mutation(api.batches.addBankRows, { batchId, version, rows, separate });
  return { t, owner, batchId, read, add };
}

describe("adding a later bank file to an open period", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("DAYTONA_API_KEY", undefined);
    vi.stubEnv("COMPOSIO_API_KEY", undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("adds only the rows the period does not hold when the statement is downloaded again", async () => {
    const { read, add } = await club();
    const result = await add(1, [...week1, row("OK3"), row(" ok3 "), row("OK4", "2026-11-04")]);
    expect(result).toEqual({ added: 3, repeated: 2, held: 0 });
    const data = await read();
    expect(data.batch.version).toBe(2);
    expect(data.transfers.map((t) => t.row)).toEqual([0, 1, 2, 3, 4]);
    // The file lists OK3 twice, so both rows are real money and the engine flags the overlap.
    expect(data.transfers.map((t) => t.mark?.label)).toEqual(["placed", "placed", "conflict", "conflict", "placed"]);
    await expect(add(2, [...week1, row("OK4", "2026-11-04")])).rejects.toThrow(/already in the period/);
    expect((await read()).transfers).toHaveLength(5);
  });

  it("holds back a row that repeats a payment recorded by hand until the treasurer says it is separate", async () => {
    const { owner, batchId, read, add } = await club();
    const chi = (await read()).members[2]._id;
    await owner.mutation(api.batches.addPayment, { batchId, version: 1, ...row(""), memberIds: [chi] });
    // The first row names Chi, like the hand entry. The second names somebody else.
    expect(await add(2, [row("CHI OKORO DUES"), row("OK4")])).toEqual({ added: 1, repeated: 0, held: 1 });
    const after = await read();
    expect(after.transfers.map((t) => t.reference)).toEqual(["OK1", "OK2", "", "OK4"]);
    expect(reportSnapshot(after).totals).toMatchObject({ paid: 4, collected: 14000 });
    expect(await add(3, [row("CHI OKORO DUES")], [0])).toEqual({ added: 1, repeated: 0, held: 0 });
    expect((await read()).transfers[4].mark?.label).toBe("conflict");
  });

  it("keeps each stored row from cancelling more than one row of the file", () => {
    const members = family.map((m, i) => ({ ...m, id: "m" + i }));
    const stored = (id: string, r: ReturnType<typeof row>, manual = false, memberIds: string[] = []) => ({
      ...r, _id: id, manual, mark: { evidence: memberIds.length ? "answer" : "code", options: [{ memberIds }] },
    });
    const held = [stored("a", row("OK1")), stored("b", row(""), true, ["m1"]), stored("c", row("typed"), true)];
    const file = [row("OK1"), row("OK1"), row(""), row("BEN OKORO"), row("ADA OKORO"), row("OK3", "2026-11-09")];
    expect(bankImport(members, held, file)).toEqual({
      repeated: [0, 2],
      // A hand entry without a member can be any payment of that day and amount.
      recorded: [{ row: 1, transferId: "c" }],
      fresh: [3, 4, 5],
    });
    expect(bankImport(members, [stored("b", row(""), true, ["m1"])], [row("BEN OKORO"), row("ADA OKORO")]))
      .toEqual({ repeated: [], fresh: [1], recorded: [{ row: 0, transferId: "b" }] });
  });

  it("rejects a stale form, a bad amount, a full period and anyone who cannot open the period", async () => {
    const { t, batchId, add, read } = await club();
    const args = { batchId, version: 1, rows: [row("OK3")], separate: [] };
    await expect(t.withIdentity({ subject: "other" }).mutation(api.batches.addBankRows, args)).rejects.toThrow(/access/);
    await expect(t.mutation(api.batches.addBankRows, args)).rejects.toThrow(/access/);
    await expect(add(1, [row("OK3", "2026-11-03", -5)])).rejects.toThrow(/amounts/);
    await expect(add(1, Array.from({ length: 2499 }, (_, i) => row("X" + i)))).rejects.toThrow(/2,500/);
    await add(1, [row("OK3")]);
    await expect(add(1, [row("OK4")])).rejects.toThrow(/changed/);
    expect((await read()).transfers).toHaveLength(3);
  });
});
