import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const execute = vi.fn();
const list = vi.fn();
vi.mock("@composio/core", () => ({
  Composio: class {
    tools = { execute };
    connectedAccounts = { list };
  },
}));

const spreadsheetId = "fictional_drive_spreadsheet_01";
const created = { successful: true, data: { spreadsheetId, sheets: [{ properties: { sheetId: 0 } }] } };

async function group(connected = true) {
  const t = convexTest(schema, modules);
  const orgId = await t.run((ctx) => ctx.db.insert("orgs", {
    name: "Oak Club", ownerName: "Sam", ownerSubject: "owner", sheetConnected: connected,
  }));
  return { t, orgId, owner: t.withIdentity({ subject: "owner" }) };
}

describe("the group's Google spreadsheet", () => {
  beforeEach(() => {
    vi.stubEnv("COMPOSIO_API_KEY", "unused-in-tests");
    vi.stubEnv("SENTRY_DSN", undefined);
    execute.mockReset().mockResolvedValue(created);
    list.mockReset().mockResolvedValue({ items: [{ status: "ACTIVE" }] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("confirms Google without creating a file, then creates one file for two reports", async () => {
    vi.useFakeTimers();
    const { t, owner, orgId } = await group(false);
    rateLimiter.register(t);
    expect(await owner.action(api.sheets.confirm, { orgId })).toBe(true);
    expect(execute).not.toHaveBeenCalled();
    expect(await owner.action(api.sheets.create, { orgId })).toBe(spreadsheetId);
    expect(execute).toHaveBeenCalledExactlyOnceWith("GOOGLESHEETS_CREATE_GOOGLE_SHEET1", {
      userId: orgId, version: "20261218_00", arguments: { title: "Oak Club" },
    });
    expect((await owner.query(api.orgs.get, { orgId }))?.sheetId).toBe(spreadsheetId);

    const batchId = await t.run(async (ctx) => {
      const rosterId = await ctx.db.insert("rosters", { orgId, source: "csv", memberCount: 1 });
      await ctx.db.insert("members", { rosterId, code: "M1", name: "Lee", household: "", due: 500 });
      return ctx.db.insert("batches", {
        orgId, rosterId, name: "Club dues", period: "May", version: 1, solvedVersion: 1,
        unclearAtStart: 0, complete: true, assumptions: { everyTransferIsDues: true, paidInFull: true },
      });
    });
    for (const sheetId of [1, 2]) {
      execute.mockResolvedValueOnce({ successful: true, data: { properties: { title: "Report " + sheetId, sheetId } } })
        .mockResolvedValueOnce({ successful: true, data: {} });
      const reportId = await owner.mutation(api.reports.create, { batchId });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      const report = await owner.query(api.reports.get, { reportId });
      expect(report?.sheetUrl).toBe(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${sheetId}`);
      expect(execute).toHaveBeenLastCalledWith("GOOGLESHEETS_VALUES_UPDATE", expect.objectContaining({
        userId: orgId, arguments: expect.objectContaining({ spreadsheet_id: spreadsheetId, range: `'Report ${sheetId}'!A1` }),
      }));
    }
    expect(execute).toHaveBeenCalledTimes(5);
  });

  it("requires the group's treasurer, a connection and a configured integration", async () => {
    const { t, owner, orgId } = await group(false);
    await expect(t.action(api.sheets.create, { orgId })).rejects.toThrow(/treasurer/);
    await expect(t.withIdentity({ subject: "other" }).action(api.sheets.create, { orgId })).rejects.toThrow(/treasurer/);
    await expect(owner.action(api.sheets.create, { orgId })).rejects.toThrow(/Connect Google first/);
    vi.stubEnv("COMPOSIO_API_KEY", undefined);
    await expect(owner.action(api.sheets.create, { orgId })).rejects.toThrow(/not switched on/);
    expect(execute).not.toHaveBeenCalled();
  });

  it("preserves a sheet linked by hand", async () => {
    const { owner, orgId } = await group();
    await owner.mutation(api.orgs.setSheet, { orgId, sheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit` });
    expect(await owner.action(api.sheets.create, { orgId })).toBe(spreadsheetId);
    expect(execute).not.toHaveBeenCalled();
  });

  it("serializes competing setup requests and reuses the winner on retry", async () => {
    const { owner, orgId } = await group();
    const first = await owner.mutation(internal.orgs.beginSheetCreation, { orgId });
    await expect(owner.action(api.sheets.create, { orgId })).rejects.toThrow(/already being created/);
    await expect(owner.mutation(api.orgs.setSheet, { orgId, sheetUrl: spreadsheetId })).rejects.toThrow(/already being created/);
    if (first.startedAt === undefined) throw new Error("Expected a pending creation");
    await owner.mutation(internal.orgs.finishSheetCreation, { orgId, startedAt: first.startedAt, sheetId: spreadsheetId });
    expect(await owner.action(api.sheets.create, { orgId })).toBe(spreadsheetId);
    expect(execute).not.toHaveBeenCalled();
  });

  it("recovers from an interrupted action and ignores a late reply", async () => {
    vi.useFakeTimers();
    const { owner, orgId } = await group();
    const { startedAt } = await owner.mutation(internal.orgs.beginSheetCreation, { orgId });
    if (startedAt === undefined) throw new Error("Expected a pending creation");
    vi.advanceTimersByTime(11 * 60_000);
    expect(await owner.action(api.sheets.create, { orgId })).toBe(spreadsheetId);
    await owner.mutation(internal.orgs.finishSheetCreation, { orgId, startedAt, sheetId: "fictional_late_spreadsheet" });
    expect((await owner.query(api.orgs.get, { orgId }))?.sheetId).toBe(spreadsheetId);
  });

  it("does not repeat a write after a network error", async () => {
    const { owner, orgId } = await group();
    execute.mockRejectedValueOnce(new Error("connection lost"));
    await expect(owner.action(api.sheets.create, { orgId })).rejects.toThrow(/Check Google Drive/);
    expect(execute).toHaveBeenCalledOnce();
    await owner.mutation(api.orgs.setSheet, { orgId, sheetUrl: spreadsheetId });
    expect((await owner.query(api.orgs.get, { orgId }))?.sheetId).toBe(spreadsheetId);
  });

  it.each([
    { successful: false, data: { spreadsheetId } },
    { successful: true, data: { sheetId: 1 } },
    { successful: true, data: { spreadsheetId: "invalid/id" } },
  ])("releases the group after an unconfirmed response %#", async (result) => {
    const { owner, orgId } = await group();
    execute.mockResolvedValueOnce(result);
    await expect(owner.action(api.sheets.create, { orgId })).rejects.toThrow(/Check Google Drive/);
    expect((await owner.query(api.orgs.get, { orgId }))?.sheetId).toBeUndefined();
    expect(await owner.action(api.sheets.create, { orgId })).toBe(spreadsheetId);
  });
});
