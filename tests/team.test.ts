import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { keyHash, newKey } from "../shared/payerLink";

const modules = import.meta.glob("../convex/**/*.ts");
const members = ["Ada", "Ben", "Chi"].map((name, i) => ({ name: name + " Okoro", code: "OK" + (i + 1), household: "Okoro", due: 3500 }));
const payment = { date: "2026-11-01", amount: 3500, sender: "", reference: "OK1" };

async function club() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  rateLimiter.register(t);
  const owner = t.withIdentity({ subject: "owner" });
  const mate = t.withIdentity({ subject: "mate" });
  const orgId = await t.run((ctx) => ctx.db.insert("orgs", { ownerSubject: "owner", ownerName: "Sam Owner", name: "Lakes" }));
  const batchId = await owner.mutation(api.batches.createFromUpload, { orgId, name: "Lakes", period: "Nov", members, transfers: [payment] });
  const invite = async (as = owner) => {
    const key = newKey();
    return { invite: await as.mutation(api.team.invite, { orgId, hash: await keyHash(key) }) as string, key };
  };
  return { t, owner, mate, orgId, batchId, invite };
}

describe("sharing a group with a second treasurer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("DAYTONA_API_KEY", undefined);
    vi.stubEnv("COMPOSIO_API_KEY", undefined);
    vi.stubEnv("WORKOS_API_KEY", undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("gives nothing to a stranger, and the link shows only the group's name until it is accepted", async () => {
    const { t, mate, orgId, batchId, invite } = await club();
    expect(await mate.query(api.batches.board, { batchId })).toBeNull();
    expect(await mate.query(api.orgs.mine)).toEqual([]);
    expect(await mate.query(api.team.list, { orgId })).toBeNull();
    await expect(invite(mate)).rejects.toThrow(/treasurer/);
    const link = await invite();
    expect(await t.query(api.team.invitation, link)).toMatchObject({ group: "Lakes", from: "Sam Owner" });
    expect(await t.query(api.team.invitation, { ...link, key: newKey() })).toBeNull();
    expect(await t.query(api.team.invitation, { ...link, invite: "nonsense" })).toBeNull();
    await expect(t.mutation(api.team.join, { ...link, name: "Nobody" })).rejects.toThrow(/Sign in/);
    await expect(mate.mutation(api.team.join, { ...link, key: newKey(), name: "Mo" })).rejects.toThrow(/no longer valid/);
    expect(await mate.query(api.batches.board, { batchId })).toBeNull();
  });

  it("lets the invited treasurer do the work under their own name, and keeps the group with its owner", async () => {
    const { t, owner, mate, orgId, batchId, invite } = await club();
    const link = await invite();
    expect(await mate.mutation(api.team.join, { ...link, name: "  Mo   Mate " })).toBe(orgId);
    // The link worked once. A third person cannot use it, and a second click changes nothing.
    await expect(t.withIdentity({ subject: "third" }).mutation(api.team.join, { ...link, name: "Eve" })).rejects.toThrow(/no longer valid/);
    expect(await t.query(api.team.invitation, link)).toBeNull();

    const groups = (await mate.query(api.orgs.mine))!;
    expect(groups.map((g) => [g.name, g.owner, g.batches.length])).toEqual([["Lakes", false, 1]]);
    expect((await owner.query(api.orgs.mine))!.map((g) => g.owner)).toEqual([true]);
    const board = (await mate.query(api.batches.board, { batchId }))!;
    expect(board.isOwner).toBe(false);
    expect((await owner.query(api.batches.board, { batchId }))!.isOwner).toBe(true);

    const ben = board.members[1]._id;
    await mate.mutation(api.batches.addPayment, { batchId, version: 1, ...payment, reference: "", date: "2026-11-05", memberIds: [ben] });
    const after = (await owner.query(api.batches.board, { batchId }))!;
    expect(after.answers[0]).toMatchObject({ byName: "Mo Mate", by: "mate", memberIds: [ben] });
    const reportId = await mate.mutation(api.reports.create, { batchId });
    expect((await owner.query(api.reports.get, { reportId }))?.createdByName).toBe("Mo Mate");
    const next = await mate.mutation(api.batches.createFromUpload, { orgId, name: "Lakes", period: "Dec", sourceBatchId: batchId, startEmpty: true, transfers: [] });
    expect((await owner.query(api.batches.board, { batchId: next }))?.members).toHaveLength(3);
    expect(await mate.query(api.orgs.collection, { orgId, batchId })).toMatchObject({ totals: { paid: 2 } });

    // What stays with the owner.
    await expect(mate.mutation(api.batches.remove, { batchId: next })).rejects.toThrow(/owner/);
    await expect(invite(mate)).rejects.toThrow(/owner/);
    await expect(mate.mutation(api.orgs.setSheet, { orgId, sheetUrl: "https://docs.google.com/spreadsheets/d/" + "a".repeat(30) })).rejects.toThrow(/owner/);
    await expect(mate.action(api.sheets.connect, { orgId })).rejects.toThrow(/owner/);
    expect(await mate.query(api.team.list, { orgId })).toMatchObject({ owner: false, ownerName: "Sam Owner", treasurers: [{ name: "Mo Mate", me: true }], invites: [] });
  });

  it("ends access the moment a treasurer is removed or leaves", async () => {
    const { t, owner, mate, orgId, batchId, invite } = await club();
    await mate.mutation(api.team.join, { ...(await invite()), name: "Mo" });
    const third = t.withIdentity({ subject: "third" });
    await third.mutation(api.team.join, { ...(await invite()), name: "Tee" });
    const open = await invite();
    const team = (await owner.query(api.team.list, { orgId }))!;
    expect(team).toMatchObject({ owner: true, treasurers: [{ name: "Mo", me: false }, { name: "Tee", me: false }] });
    expect(team.invites).toHaveLength(1);
    // A treasurer cannot remove a colleague, only themselves.
    await expect(mate.mutation(api.team.remove, { seatId: team.treasurers[1]._id })).rejects.toThrow(/owner/);
    await mate.mutation(api.team.remove, { seatId: team.treasurers[0]._id });
    expect(await mate.query(api.batches.board, { batchId })).toBeNull();
    expect(await mate.query(api.orgs.mine)).toEqual([]);
    await owner.mutation(api.team.remove, { seatId: team.treasurers[1]._id });
    expect(await third.query(api.batches.board, { batchId })).toBeNull();
    await expect(third.mutation(api.batches.addPayment, { batchId, version: 1, ...payment, reference: "OK2", memberIds: [] })).rejects.toThrow(/access/);
    await expect(mate.mutation(api.team.cancel, { inviteId: team.invites[0]._id })).rejects.toThrow(/treasurer/);
    await owner.mutation(api.team.cancel, { inviteId: team.invites[0]._id });
    await expect(mate.mutation(api.team.join, { ...open, name: "Mo" })).rejects.toThrow(/no longer valid/);
  });

  it("expires a link after a week and keeps a group to ten invited treasurers", async () => {
    const { t, owner, mate, orgId, invite } = await club();
    const old = await invite();
    vi.setSystemTime(Date.now() + 7 * 24 * 60 * 60 * 1000 + 1);
    await expect(mate.mutation(api.team.join, { ...old, name: "Mo" })).rejects.toThrow(/no longer valid/);
    // The owner opening their own link takes no seat and leaves it usable.
    const link = await invite();
    expect(await owner.mutation(api.team.join, { ...link, name: "Sam" })).toBe(orgId);
    expect(await t.query(api.team.invitation, link)).not.toBeNull();
    for (let i = 0; i < 9; i++) await invite();
    await expect(invite()).rejects.toThrow(/up to 10/);
    expect((await owner.query(api.team.list, { orgId }))?.invites).toHaveLength(10);
  });
});
