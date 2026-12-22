/**
 * Reports: a frozen, numbered copy of who is paid, unpaid and undecided, with
 * the reason beside each name. Freezing matters: a later answer must not
 * silently change what the committee already signed off.
 *
 * The same rows are offered as a CSV download and written to a new tab of a
 * Google Sheet through Composio (./sheets.ts).
 */
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { openBatch, requireBatch } from "./orgs";
import { MAX_ROWS } from "./schema";
import { limits } from "./solve";

const WORDS: Record<string, string> = {
  paid: "Paid", partPaid: "Part paid", unpaid: "Not paid", depends: "Undecided", conflict: "Undecided",
};

export const create = mutation({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { batch, actor } = await requireBatch(ctx, args.batchId, args.demoToken);
    if (batch.solvedVersion !== batch.version) throw new ConvexError("The batch is still being checked. Try again in a moment.");
    const [members, labels, transfers, earlier, org] = await Promise.all([
      ctx.db.query("members").withIndex("by_roster", (q) => q.eq("rosterId", batch.rosterId)).take(MAX_ROWS),
      ctx.db.query("memberLabels").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS),
      ctx.db.query("transfers").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS),
      ctx.db.query("reports").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS),
      batch.orgId ? ctx.db.get("orgs", batch.orgId) : null,
    ]);
    const mark = new Map(labels.map((l) => [l.memberId, l]));
    const amount = new Map(transfers.map((t) => [t._id, t.amount]));
    const totals = { paid: 0, partPaid: 0, unpaid: 0, undecided: 0, collected: 0 };
    const rows = members.map((m) => {
      const l = mark.get(m._id);
      const label = l?.label ?? "unpaid";
      if (label === "paid") { totals.paid++; totals.collected += m.due; }
      else if (label === "partPaid") { totals.partPaid++; totals.collected += l?.paidBy ? (amount.get(l.paidBy) ?? 0) : 0; }
      else if (label === "unpaid") totals.unpaid++;
      else totals.undecided++;
      return { code: m.code, name: m.name, household: m.household, due: m.due, status: WORDS[label], reason: l?.why ?? "" };
    });
    const code = Math.random().toString(36).slice(2, 6).toUpperCase();
    const number = `DD-${String(earlier.length + 1).padStart(2, "0")}-${code}`;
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
