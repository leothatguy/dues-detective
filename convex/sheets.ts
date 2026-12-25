"use node";
/**
 * Google Sheets through Composio.
 *
 * `writeReport` adds a new tab to a spreadsheet and writes a frozen report into
 * it: one row per member with status and reason. Composio holds the Google
 * sign-in, so this app never sees a Google password or token, and the builder
 * needs no review by Google. Demo reports go to a sheet the builder connected
 * once; a treasurer connects their own account with `connect`.
 */
import { Composio } from "@composio/core";
import { ConvexError, v } from "convex/values";
import { api, internal } from "./_generated/api";
import { env, action, internalAction } from "./_generated/server";
import { watched } from "./monitoring";

const TOOLKIT = "googlesheets";
const VERSION = "20261218_00"; // pinned toolkit version, so a Composio release cannot change the arguments
const composio = () => new Composio({ apiKey: env.COMPOSIO_API_KEY });
const money = (minor: number) => (minor / 100).toFixed(2);

/** Create one spreadsheet in the group's connected account, then reuse it for report tabs. */
export const create = action({
  args: { orgId: v.id("orgs") },
  handler: async (ctx, { orgId }): Promise<string> => {
    if (!env.COMPOSIO_API_KEY) throw new ConvexError("Google Sheets is not switched on for this site yet.");
    const request = await ctx.runMutation(internal.orgs.beginSheetCreation, { orgId });
    if (request.existing !== undefined) return request.existing;

    const sheetId = await watched("sheets.create", {}, async () => {
      const result = await composio().tools.execute("GOOGLESHEETS_CREATE_GOOGLE_SHEET1", {
        userId: orgId, version: VERSION, arguments: { title: request.name },
      });
      const id = result.data.spreadsheetId;
      if (!result.successful || typeof id !== "string" || !/^[a-zA-Z0-9_-]{20,}$/.test(id)) {
        throw new Error("Composio did not confirm a new Google spreadsheet.");
      }
      return id;
    }).catch(() => undefined);

    // Release the reservation on failure too. Never automatically retry a Drive write.
    const saved = await ctx.runMutation(internal.orgs.finishSheetCreation, {
      orgId, startedAt: request.startedAt, sheetId,
    });
    if (!saved) throw new ConvexError("Could not confirm the new sheet. Check Google Drive before trying again.");
    return saved;
  },
});

export const writeReport = internalAction({
  args: { reportId: v.id("reports") },
  handler: async (ctx, { reportId }) => {
    const job = await ctx.runQuery(internal.reports.forSheet, { reportId });
    if (!job) return;
    const { report, spreadsheetId, userId } = job;
    if (!spreadsheetId || !userId) return void (await ctx.runMutation(internal.reports.sheetDone, { reportId, error: "No Google Sheet is connected." }));
    try {
      const sheetUrl = await watched("sheets.writeReport", { report: report.number, rows: report.rows.length }, async () => {
        const run = async (slug: string, args: Record<string, unknown>) => {
          const res = await composio().tools.execute(slug, { userId, arguments: args, version: VERSION });
          if (!res.successful) throw new Error(`${slug}: ${res.error ?? "failed"}`);
          return res.data;
        };
        // The rows, exactly as in the CSV download.
        const t = report.totals;
        const values = [
          [`Dues Detective report ${report.number}`, job.batchName, job.period],
          [`Paid ${t.paid}`, `Part paid ${t.partPaid}`, `Not paid ${t.unpaid}`, `Undecided ${t.undecided}`, `Collected ${money(t.collected)}`],
          [],
          ["Code", "Member", "Household", "Due", "Status", "Reason"],
          ...report.rows.map((r) => [r.code, r.name, r.household, money(r.due), r.status, r.reason]),
        ];
        // 1. A new tab named after the report number, no bigger than the report,
        //    so a busy sheet stays far below Google's limit on cells.
        const added = await run("GOOGLESHEETS_ADD_SHEET", {
          spreadsheet_id: spreadsheetId, title: report.number, force_unique: true,
          properties: { gridProperties: { rowCount: values.length, columnCount: 6, frozenRowCount: 4 } },
        });
        const tab = findSheet(added) ?? { title: report.number, sheetId: undefined };
        // 2. The rows.
        await run("GOOGLESHEETS_VALUES_UPDATE", {
          spreadsheet_id: spreadsheetId, range: `'${tab.title.replace(/'/g, "''")}'!A1`, values, value_input_option: "RAW",
        });
        return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit` + (tab.sheetId !== undefined ? `#gid=${tab.sheetId}` : "");
      });
      await ctx.runMutation(internal.reports.sheetDone, { reportId, sheetUrl });
    } catch (error) {
      await ctx.runMutation(internal.reports.sheetDone, { reportId, error: String(error).slice(0, 300) });
    }
  },
});

/** Pull the new tab's title and id out of Google's reply, wherever Composio nests it. */
function findSheet(data: unknown): { title: string; sheetId: number | undefined } | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  if (typeof o.title === "string" && (typeof o.sheetId === "number" || typeof o.sheet_id === "number")) {
    return { title: o.title, sheetId: (o.sheetId ?? o.sheet_id) as number };
  }
  for (const value of Object.values(o)) {
    const found = Array.isArray(value) ? value.map(findSheet).find(Boolean) : findSheet(value);
    if (found) return found;
  }
  return null;
}

/** Start Google sign-in for a group. Returns the Composio link the treasurer opens. */
export const connect = action({
  args: { orgId: v.id("orgs") },
  handler: async (ctx, { orgId }): Promise<string> => {
    const org = await ctx.runQuery(api.orgs.get, { orgId });
    if (!org?.owner) throw new ConvexError("Only the group's owner can connect Google.");
    if (!env.COMPOSIO_API_KEY) throw new ConvexError("Google Sheets is not switched on for this site yet.");
    const request = await composio().toolkits.authorize(orgId, TOOLKIT);
    if (!request.redirectUrl) throw new ConvexError("Google sign-in could not be started.");
    return request.redirectUrl;
  },
});

/** After the treasurer comes back from Google: is the account connected? */
export const confirm = action({
  args: { orgId: v.id("orgs") },
  handler: async (ctx, { orgId }): Promise<boolean> => {
    const org = await ctx.runQuery(api.orgs.get, { orgId });
    if (!org?.owner || !env.COMPOSIO_API_KEY) return false;
    const accounts = await composio().connectedAccounts.list({ userIds: [orgId], toolkitSlugs: [TOOLKIT], statuses: ["ACTIVE"] });
    const connected = accounts.items.length > 0;
    await ctx.runMutation(internal.orgs.linked, { orgId, sheetConnected: connected });
    return connected;
  },
});
