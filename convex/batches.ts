/**
 * Batches: one period of bank transfers checked against one member list.
 *
 * The board the treasurer sees is a single live query (`board`). Every answer,
 * switch or solver result is a mutation, so two browsers on the same batch see
 * each other's work without a refresh. The demo needs no sign-in: each visitor
 * gets a private copy tied to a random token kept in their browser, and a cron
 * (./crons.ts) deletes it after 24 hours.
 */
import { ConvexError, v } from "convex/values";
import { demoClub, demoMembers, demoTransfers } from "../shared/demoBatch";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { openBatch, requireBatch, requireOrg } from "./orgs";
import { MAX_ROWS, vAssumptions } from "./schema";
import { limits, resolve } from "./solve";

const DAY = 24 * 60 * 60 * 1000;
const START = { everyTransferIsDues: true, paidInFull: true };

/** Everything the board shows, in one reactive read. Null if the caller may not open the batch. */
export const board = query({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const found = await openBatch(ctx, args.batchId, args.demoToken);
    if (!found) return null;
    const { batch } = found;
    const [members, transfers, tLabels, mLabels, answers, runs, reports, org] = await Promise.all([
      ctx.db.query("members").withIndex("by_roster", (q) => q.eq("rosterId", batch.rosterId)).take(MAX_ROWS),
      ctx.db.query("transfers").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS),
      ctx.db.query("transferLabels").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS),
      ctx.db.query("memberLabels").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS),
      ctx.db.query("answers").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).order("desc").take(200),
      ctx.db.query("solverRuns").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).order("desc").take(1),
      ctx.db.query("reports").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).order("desc").take(10),
      batch.orgId ? ctx.db.get("orgs", batch.orgId) : null,
    ]);
    const tl = new Map(tLabels.map((l) => [l.transferId, l]));
    const ml = new Map(mLabels.map((l) => [l.memberId, l]));
    return {
      batch,
      isDemo: !!batch.demoSessionId,
      orgName: org?.name ?? demoClub.name,
      canWriteSheet: batch.demoSessionId ? !!env.DEMO_SHEET_ID && !!env.COMPOSIO_API_KEY : !!org?.sheetId && !!org?.sheetConnected,
      members: members.map((m) => ({ ...m, mark: ml.get(m._id) ?? null })),
      transfers: transfers.map((t) => ({ ...t, mark: tl.get(t._id) ?? null })),
      answers,
      run: runs[0] ?? null,
      reports: reports.map(({ rows, ...r }) => ({ ...r, rowCount: rows.length })),
    };
  },
});

type NewMember = { code: string; name: string; household: string; due: number };
type NewTransfer = { date: string; amount: number; sender: string; reference: string };

async function createBatch(
  ctx: MutationCtx,
  owner: { orgId?: Id<"orgs">; demoSessionId?: Id<"demoSessions"> },
  meta: { name: string; period: string; source: "demo" | "csv" | "sheet" },
  members: NewMember[], transfers: NewTransfer[],
): Promise<Id<"batches">> {
  const rosterId = await ctx.db.insert("rosters", { ...owner, source: meta.source, memberCount: members.length });
  for (const m of members) await ctx.db.insert("members", { rosterId, ...m });
  const batchId = await ctx.db.insert("batches", {
    ...owner, rosterId, name: meta.name, period: meta.period, assumptions: START,
    version: 1, solvedVersion: 0, unclearAtStart: 0, complete: true,
  });
  let row = 0;
  for (const t of transfers) await ctx.db.insert("transfers", { batchId, row: row++, ...t });
  await resolve(ctx, (await ctx.db.get("batches", batchId))!, 1, true);
  return batchId;
}

/** Open the demo. The same visitor gets the same private copy back until it expires. */
export const startDemo = mutation({
  args: { demoToken: v.string(), fresh: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    if (args.demoToken.length < 16 || args.demoToken.length > 80) throw new ConvexError("Bad demo token.");
    const session = await ctx.db.query("demoSessions").withIndex("by_token", (q) => q.eq("token", args.demoToken)).unique();
    if (session) {
      const existing = await ctx.db.query("batches").withIndex("by_demo", (q) => q.eq("demoSessionId", session._id)).first();
      if (existing && !args.fresh) return existing._id;
      if (existing) await erase(ctx, existing);
    }
    await limits.limit(ctx, "startDemo", { throws: true });
    const demoSessionId = session?._id ?? (await ctx.db.insert("demoSessions", { token: args.demoToken, expiresAt: Date.now() + DAY }));
    return createBatch(ctx, { demoSessionId }, { name: demoClub.name, period: demoClub.period, source: "demo" },
      demoMembers.map(({ code, name, household, due }) => ({ code, name, household, due })),
      demoTransfers.map(({ date, amount, sender, reference }) => ({ date, amount, sender, reference })));
  },
});

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

/** A treasurer's own batch, from two CSV files parsed in the browser. */
export const createFromUpload = mutation({
  args: {
    orgId: v.id("orgs"), name: v.string(), period: v.string(),
    members: v.array(v.object({ code: v.string(), name: v.string(), household: v.string(), due: v.number() })),
    transfers: v.array(v.object({ date: v.string(), amount: v.number(), sender: v.string(), reference: v.string() })),
  },
  handler: async (ctx, args) => {
    const org = await requireOrg(ctx, args.orgId);
    await limits.limit(ctx, "upload", { key: org.ownerSubject, throws: true });
    if (!args.members.length || !args.transfers.length) throw new ConvexError("Both files need at least one row.");
    if (args.members.length > 1500 || args.transfers.length > 2500) throw new ConvexError("That is more than one batch can hold: 1,500 members and 2,500 transfers.");
    const members = args.members.map((m, i) => ({
      code: clean(m.code, 24) || "M" + String(i + 1).padStart(3, "0"), name: clean(m.name, 80),
      household: clean(m.household, 60), due: Math.round(m.due),
    })).filter((m) => m.name && m.due > 0);
    const transfers = args.transfers.map((t) => ({
      date: clean(t.date, 10), amount: Math.round(t.amount), sender: clean(t.sender, 80), reference: clean(t.reference, 140),
    })).filter((t) => t.amount > 0);
    if (!members.length || !transfers.length) throw new ConvexError("No usable rows: check the amount columns.");
    return createBatch(ctx, { orgId: org._id }, { name: clean(args.name, 80) || org.name, period: clean(args.period, 40), source: "csv" }, members, transfers);
  },
});

/** Flip one of the two assumptions. Raises the version and re-labels in the same transaction. */
export const setAssumptions = mutation({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()), assumptions: vAssumptions },
  handler: async (ctx, args) => {
    const { batch } = await requireBatch(ctx, args.batchId, args.demoToken);
    await limits.limit(ctx, "answer", { key: batch._id, throws: true });
    const version = batch.version + 1;
    await ctx.db.patch("batches", batch._id, { assumptions: args.assumptions, version });
    await resolve(ctx, { ...batch, assumptions: args.assumptions, version }, version);
  },
});

export const remove = mutation({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { batch } = await requireBatch(ctx, args.batchId, args.demoToken);
    await erase(ctx, batch);
  },
});

/** Delete a batch and every row that belongs to it: member list, transfers, labels, answers, reports. */
async function erase(ctx: MutationCtx, batch: Doc<"batches">): Promise<void> {
  for (const table of ["transfers", "transferLabels", "memberLabels", "answers", "solverRuns", "reports"] as const) {
    for (const row of await ctx.db.query(table).withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS)) await ctx.db.delete(table, row._id);
  }
  for (const m of await ctx.db.query("members").withIndex("by_roster", (q) => q.eq("rosterId", batch.rosterId)).take(MAX_ROWS)) await ctx.db.delete("members", m._id);
  await ctx.db.delete("rosters", batch.rosterId);
  await ctx.db.delete("batches", batch._id);
}

/** Cron target: remove demo copies older than 24 hours, a few at a time. */
export const sweepDemos = internalMutation({
  args: {},
  handler: async (ctx) => {
    const expired = await ctx.db.query("demoSessions").withIndex("by_expiry", (q) => q.lt("expiresAt", Date.now())).take(20);
    for (const session of expired) {
      for (const batch of await ctx.db.query("batches").withIndex("by_demo", (q) => q.eq("demoSessionId", session._id)).take(MAX_ROWS)) await erase(ctx, batch);
      await ctx.db.delete("demoSessions", session._id);
    }
    return expired.length;
  },
});
