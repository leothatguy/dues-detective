import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

describe("saved report history", () => {
  it("pages past the board's latest ten copies and checks access on every read", async () => {
    const t = convexTest(schema, modules);
    rateLimiter.register(t);
    const owner = t.withIdentity({ subject: "owner" });
    const other = t.withIdentity({ subject: "other" });
    const orgId = await t.run((ctx) => ctx.db.insert("orgs", {
      name: "Test club", ownerName: "Pat", ownerSubject: "owner",
    }));
    const batchId = await owner.mutation(api.batches.createFromUpload, {
      orgId, name: "Test", period: "November",
      members: [{ code: "O1", name: "Ada Okoro", household: "Okoro", due: 3500 }],
      transfers: [{ date: "2026-11-02", amount: 3500, reference: "O1", sender: "" }],
    });
    const ids = [];
    for (let i = 0; i < 12; i++) ids.push(await owner.mutation(api.reports.create, { batchId }));
    const recent = (await owner.query(api.batches.board, { batchId }))!.reports;
    expect(recent).toHaveLength(10);
    const first = await owner.query(api.reports.history, { batchId, paginationOpts: { numItems: 10, cursor: null } });
    expect(first.page).toEqual(recent);
    expect(first.page[0].number).toMatch(/^DD-12-/);
    expect(first.isDone).toBe(false);
    const next = { batchId, paginationOpts: { numItems: 10, cursor: first.continueCursor } };
    const older = await owner.query(api.reports.history, next);
    expect(older.isDone).toBe(true);
    expect(older.page.map((report) => report._id)).toEqual([ids[1], ids[0]]);
    expect(older.page[1].number).toMatch(/^DD-01-/);
    expect(older.page[1]).not.toHaveProperty("rows");
    expect((await owner.query(api.reports.get, { reportId: ids[0] }))?.rows[0].status).toBe("Paid");
    expect((await other.query(api.reports.history, next)).page).toEqual([]);
    expect((await t.query(api.reports.history, next)).page).toEqual([]);
    expect(await other.query(api.reports.get, { reportId: ids[0] })).toBeNull();
  });
});
