/**
 * Reports: a frozen, numbered copy of who is paid, unpaid and undecided, with
 * the reason beside each name. Freezing matters: a later answer must not
 * silently change what the committee already signed off.
 *
 * The same rows are offered as a CSV download and written to a new tab of a
 * Google Sheet through Composio (./sheets.ts).
 */
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { reportSnapshot } from "../shared/collections";
import { internal } from "./_generated/api";
import { env, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { openBatch, readLedger, requireBatch } from "./orgs";
import { limits } from "./solve";

export const create = mutation({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { batch, actor } = await requireBatch(ctx, args.batchId, args.demoToken);
    if (batch.solvedVersion !== batch.version) throw new ConvexError("The batch is still being checked. Try again in a moment.");
    const [ledger, latest, org] = await Promise.all([
      readLedger(ctx, batch),
      ctx.db.query("reports").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).order("desc").first(),
      batch.orgId ? ctx.db.get("orgs", batch.orgId) : null,
    ]);
    const { disputed, totals, rows } = reportSnapshot(ledger);
    if (disputed) throw new ConvexError("The two checks disagree. Review this batch before saving a report.");
    const code = Math.random().toString(36).slice(2, 6).toUpperCase();
    // Read one report for the sequence, even when years of copies exist.
    const sequence = latest ? Number(latest.number.split("-")[1]) + 1 : 1;
    const number = `DD-${String(sequence).padStart(2, "0")}-${code}`;
    const target = batch.demoSessionId ? !!env.DEMO_SHEET_ID : !!org?.sheetId && !!org.sheetConnected;
    const allowed = target && !!env.COMPOSIO_API_KEY && (await limits.limit(ctx, "sheetReport")).ok;
    const reportId = await ctx.db.insert("reports", {
      batchId: batch._id, number, batchVersion: batch.version, createdByName: actor.name, totals, rows,
      sheet: allowed ? "writing" : "none",
    });
    if (allowed) await ctx.scheduler.runAfter(0, internal.sheets.writeReport, { reportId });
    return reportId;
  },
});

/** List metadata only. The download checks access again before reading rows. */
export const history = query({
  args: {
    batchId: v.id("batches"), demoToken: v.optional(v.string()), paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    if (!(await openBatch(ctx, args.batchId, args.demoToken))) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const result = await ctx.db.query("reports").withIndex("by_batch", (q) => q.eq("batchId", args.batchId))
      .order("desc").paginate({ ...args.paginationOpts, maximumRowsRead: 16, maximumBytesRead: 10 * 1024 * 1024 });
    return { ...result, page: result.page.map(({ rows, ...report }) => ({ ...report, rowCount: rows.length })) };
  },
});

export const get = query({
  args: { reportId: v.id("reports"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const report = await ctx.db.get("reports", args.reportId);
    if (!report || !(await openBatch(ctx, report.batchId, args.demoToken))) return null;
    return report;
  },
});

/** What the sheet writer needs: the frozen rows and which spreadsheet to write to. */
export const forSheet = internalQuery({
  args: { reportId: v.id("reports") },
  handler: async (ctx, args) => {
    const report = await ctx.db.get("reports", args.reportId);
    const batch = report && (await ctx.db.get("batches", report.batchId));
    if (!report || !batch) return null;
    const org = batch.orgId ? await ctx.db.get("orgs", batch.orgId) : null;
    return {
      report, batchName: batch.name, period: batch.period,
      // Demo reports go to the builder's own sheet; a treasurer's go to the sheet they connected.
      spreadsheetId: batch.demoSessionId ? env.DEMO_SHEET_ID : org?.sheetId,
      userId: batch.demoSessionId ? (env.DEMO_SHEET_USER ?? "dues-detective-demo") : org?._id,
    };
  },
});

export const sheetDone = internalMutation({
  args: { reportId: v.id("reports"), sheetUrl: v.optional(v.string()), error: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get("reports", args.reportId))) return;
    await ctx.db.patch("reports", args.reportId, args.sheetUrl
      ? { sheet: "written", sheetUrl: args.sheetUrl }
      : { sheet: "failed", sheetError: args.error ?? "The sheet could not be written." });
  },
});
