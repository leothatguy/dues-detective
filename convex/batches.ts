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
import { reportSnapshot } from "../shared/collections";
import { explainDecision } from "../shared/explanation";
import { bankImport, bankRow, newMembers, periodKey, sameBankRow, tidy, validAmount, validDate } from "../shared/periodChanges";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { openBatch, readLedger, requireBatch, requireOrg } from "./orgs";
import { MAX_ROWS, vAssumptions } from "./schema";
import { limits, resolve } from "./solve";

const DAY = 24 * 60 * 60 * 1000;
const START = { everyTransferIsDues: true, paidInFull: true };
const MAX_TOLERANCE = 1_000_000; // minor units

/** Everything the board shows, in one reactive read. Null if the caller may not open the batch. */
export const board = query({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const found = await openBatch(ctx, args.batchId, args.demoToken);
    if (!found) return null;
    const { batch } = found;
    const [ledger, answers, reports, org] = await Promise.all([
      readLedger(ctx, batch),
      ctx.db.query("answers").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).order("desc").take(200),
      ctx.db.query("reports").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).order("desc").take(10),
      batch.orgId ? ctx.db.get("orgs", batch.orgId) : null,
    ]);
    return {
      ...ledger,
      isDemo: !!batch.demoSessionId,
      isOwner: found.owner,
      orgName: org?.name ?? demoClub.name,
      canWriteSheet: batch.demoSessionId ? !!env.DEMO_SHEET_ID && !!env.COMPOSIO_API_KEY : !!org?.sheetId && !!org?.sheetConnected,
      answers,
      reports: reports.map(({ rows, ...r }) => ({ ...r, rowCount: rows.length })),
    };
  },
});

type NewMember = { code: string; name: string; household: string; due: number; carried?: number };
type NewTransfer = { date: string; amount: number; sender: string; reference: string };

async function createBatch(
  ctx: MutationCtx,
  owner: { orgId?: Id<"orgs">; demoSessionId?: Id<"demoSessions"> },
  meta: { name: string; period: string; source: "demo" | "csv" | "sheet"; carriedFrom?: string },
  members: NewMember[], transfers: NewTransfer[],
): Promise<Id<"batches">> {
  const rosterId = await ctx.db.insert("rosters", { ...owner, source: meta.source, memberCount: members.length });
  for (const m of members) await ctx.db.insert("members", { rosterId, ...m });
  const batchId = await ctx.db.insert("batches", {
    ...owner, rosterId, name: meta.name, period: meta.period, periodKey: periodKey(meta.period),
    carriedFrom: meta.carriedFrom, assumptions: START,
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

// Always load the original list inside the write transaction. A preview can
// outlive the batch in another browser tab, and its rows are never trusted.
// `due` is each person's own dues for one period. `owed` is what they still
// owe in that period, and only when its evidence supports a single amount.
async function previousList(ctx: QueryCtx, orgId: Id<"orgs">, batchId: Id<"batches">) {
  const found = await openBatch(ctx, batchId, undefined);
  if (!found || found.batch.orgId !== orgId) return null;
  const roster = await ctx.db.get("rosters", found.batch.rosterId);
  if (!roster || roster.orgId !== orgId || roster.demoSessionId || roster.source === "demo" ||
      roster.memberCount < 1 || roster.memberCount > 1500) return null;
  const ledger = await readLedger(ctx, found.batch);
  if (ledger.members.length !== roster.memberCount) return null;
  const { balances } = reportSnapshot(ledger);
  const carry = { members: 0, total: 0, unclear: 0 };
  const members = ledger.members.map(({ _id, code, name, household, due, carried }) => {
    const owed = balances.get(_id);
    if (owed === undefined) carry.unclear++;
    else if (owed > 0) { carry.members++; carry.total += owed; }
    return { code, name, household, due: due - (carried ?? 0), owed: owed ?? 0 };
  });
  return { source: roster.source, period: found.batch.period, members, carry };
}

export const memberList = query({
  args: { orgId: v.id("orgs"), batchId: v.id("batches") },
  handler: async (ctx, { orgId, batchId }) => {
    const list = await previousList(ctx, orgId, batchId);
    if (!list) return null;
    return {
      count: list.members.length,
      totalDue: list.members.reduce((sum, m) => sum + m.due, 0),
      preview: list.members.slice(0, 10),
      carry: list.carry,
    };
  },
});

/** A fresh roster for every period keeps answers and deletion independent. */
export const createFromUpload = mutation({
  args: {
    orgId: v.id("orgs"), name: v.string(), period: v.string(),
    members: v.optional(v.array(v.object({ code: v.string(), name: v.string(), household: v.string(), due: v.number() }))),
    sourceBatchId: v.optional(v.id("batches")), startEmpty: v.optional(v.boolean()),
    carry: v.optional(v.boolean()), // add each person's clear unpaid balance to their dues
    transfers: v.array(v.object({ date: v.string(), amount: v.number(), sender: v.string(), reference: v.string() })),
  },
  handler: async (ctx, args) => {
    const org = await requireOrg(ctx, args.orgId);
    await limits.limit(ctx, "upload", { key: org.ownerSubject, throws: true });
    if ((args.members === undefined) === (args.sourceBatchId === undefined)) {
      throw new ConvexError("Choose one member list for this period.");
    }
    const prior = args.sourceBatchId ? await previousList(ctx, org._id, args.sourceBatchId) : null;
    const rows = args.members ?? prior?.members;
    if (!rows) throw new ConvexError("This member list is unavailable. Choose a different period or upload a CSV.");
    if (args.startEmpty && args.transfers.length) throw new ConvexError("Choose either a bank export or an empty payment list.");
    if (!rows.length || (!args.transfers.length && !args.startEmpty)) throw new ConvexError("The member list and bank export each need at least one row.");
    if (rows.length > 1500 || args.transfers.length > 2500) throw new ConvexError("A period can hold up to 1,500 members and 2,500 payments.");
    if (args.carry && !prior) throw new ConvexError("Balances can only be carried from an earlier period.");
    const carried = !!args.carry && !!prior?.carry.total;
    const members: NewMember[] = prior?.members.map(({ owed, ...m }) =>
      carried && owed ? { ...m, due: m.due + owed, carried: owed } : m) ?? rows.map((m, i) => ({
      code: clean(m.code, 24) || "M" + String(i + 1).padStart(3, "0"), name: clean(m.name, 80),
      household: clean(m.household, 60), due: Math.round(m.due),
    })).filter((m) => m.name && m.due > 0);
    const transfers = args.transfers.map((t) => ({
      date: clean(t.date, 10), amount: Math.round(t.amount), sender: clean(t.sender, 80), reference: clean(t.reference, 140),
    })).filter((t) => t.amount > 0);
    if (!members.length || (!transfers.length && !args.startEmpty)) throw new ConvexError("No usable rows: check the amount columns.");
    const period = tidy(args.period);
    if (!period || period.length > 40) throw new ConvexError("Enter a period name of up to 40 characters.");
    // Check older names and concurrent starts in the same transaction as creation.
    const key = periodKey(period);
    const named = (label?: string) => ctx.db.query("batches")
      .withIndex("by_period", (q) => q.eq("orgId", org._id).eq("periodKey", label));
    const [existing, legacy] = await Promise.all([named(key).first(), named().take(MAX_ROWS)]);
    if (existing || legacy.some((b) => periodKey(b.period) === key)) {
      throw new ConvexError("This period already exists. Open it from My groups or use a different name.");
    }
    return createBatch(ctx, { orgId: org._id }, {
      name: clean(args.name, 80) || org.name, period, source: prior?.source ?? "csv", carriedFrom: carried ? prior?.period : undefined,
    }, members, transfers);
  },
});

const edit = { batchId: v.id("batches"), version: v.number() };

// Only a treasurer of the group may extend a real period. A second submit or a
// stale tab cannot append the same information against a newer version of the ledger.
async function editable(ctx: MutationCtx, args: { batchId: Id<"batches">; version: number }) {
  const found = await requireBatch(ctx, args.batchId, undefined);
  const { batch } = found;
  if (!batch.orgId || batch.demoSessionId) throw new ConvexError("Open a group you manage to update its dues.");
  if (batch.version !== args.version || batch.solvedVersion !== batch.version) {
    throw new ConvexError("This period changed. Close this form and check the latest entries first.");
  }
  await limits.limit(ctx, "answer", { key: batch._id, throws: true });
  return found;
}

export const addMembers = mutation({
  args: { ...edit, household: v.string(), members: v.array(v.object({ name: v.string(), code: v.string(), due: v.number() })) },
  handler: async (ctx, args) => {
    const { batch } = await editable(ctx, args);
    const roster = await ctx.db.get("rosters", batch.rosterId);
    const current = await ctx.db.query("members").withIndex("by_roster", (q) => q.eq("rosterId", batch.rosterId)).take(1501);
    if (!roster || roster.orgId !== batch.orgId || roster.memberCount !== current.length) throw new ConvexError("This member list is unavailable.");
    const result = newMembers(current, args.household, args.members);
    if (!result.members) throw new ConvexError(result.error);
    for (const m of result.members) await ctx.db.insert("members", { rosterId: batch.rosterId, ...m });
    await ctx.db.patch("rosters", batch.rosterId, { memberCount: current.length + result.members.length });
    const version = batch.version + 1;
    await ctx.db.patch("batches", batch._id, { version });
    await resolve(ctx, { ...batch, version }, version);
    return result.members.length;
  },
});

export const addPayment = mutation({
  args: {
    ...edit, date: v.string(), amount: v.number(), sender: v.string(), reference: v.string(),
    memberIds: v.array(v.id("members")), distinctPayment: v.optional(v.boolean()),
    confirmPrior: v.optional(v.id("transfers")),
  },
  handler: async (ctx, args) => {
    const { batch, actor } = await editable(ctx, args);
    const { memberIds, amount, date } = args;
    const row = { date, amount, reference: tidy(args.reference), sender: tidy(args.sender) };
    if (!validDate(date) || !validAmount(amount) || row.reference.length > 140 || row.sender.length > 80) {
      throw new ConvexError("Check the date, amount, sender and reference.");
    }
    const ledger = await readLedger(ctx, batch);
    if (ledger.transfers.length >= MAX_ROWS) throw new ConvexError("This period already has 2,500 payments.");
    if (!args.distinctPayment && ledger.transfers.some((t) => sameBankRow(t, row))) {
      throw new ConvexError("An identical transfer already exists. Check the bank statement first.");
    }
    const ids = new Set(memberIds);
    const selected = ledger.members.filter((m) => ids.has(m._id));
    if (selected.length !== memberIds.length) throw new ConvexError("Select distinct members of this period.");
    const { balances } = reportSnapshot(ledger);
    const one = selected.length === 1 ? selected[0] : undefined;
    const owing = selected.reduce((sum, m) => sum + (balances.get(m._id) ?? m.due), 0);
    const slack = batch.assumptions.tolerance ?? 0;
    if (selected.some((m) => balances.get(m._id) === 0)) throw new ConvexError("A selected member is already paid. Review the earlier payment.");
    if (selected.length && (amount > owing + slack || (!one && (Math.abs(amount - owing) > slack || selected.some((m) => m.mark?.label === "partPaid"))))) {
      throw new ConvexError("A family payment must match the selected full dues. Record individual instalments separately.");
    }
    const prior = one?.mark?.label === "partPaid" && ledger.transfers.find((t) => t._id === one.mark?.paidBy);
    if (one?.mark?.label === "partPaid" && (!prior || !balances.has(one._id))) {
      throw new ConvexError("Clarify how the previous payment was split before adding to it.");
    }
    const required = prior && prior.mark?.evidence !== "answer" ? prior._id : undefined;
    if (args.confirmPrior !== required) throw new ConvexError("Check and confirm the earlier part payment before continuing.");
    const version = batch.version + 1;
    const transferId = await ctx.db.insert("transfers", { ...row, batchId: batch._id, row: ledger.transfers.length, manual: true });
    const confirm = (id: Id<"transfers">) => ctx.db.insert("answers", {
      batchId: batch._id, transferId: id, kind: "confirm", memberIds, by: actor.id, byName: actor.name, atVersion: version,
    });
    if (required) await confirm(required);
    const answer = memberIds.length ? await confirm(transferId) : undefined;
    await ctx.db.patch("batches", batch._id, { version });
    const result = await resolve(ctx, { ...batch, version }, version);
    if (answer && batch.complete && result.solution.stats.complete) {
      const explanation = explainDecision(result, transferId, version);
      if (explanation) await ctx.db.patch("answers", answer, { explanation });
    }
    return transferId;
  },
});

/**
 * Add a later bank file to an open period. Rows the period already holds are
 * left out, so the same statement can be downloaded and added again as the
 * month goes on. `separate` lists the rows the treasurer checked against a
 * payment recorded by hand and wants added as well.
 */
export const addBankRows = mutation({
  args: {
    ...edit, separate: v.array(v.number()),
    rows: v.array(v.object({ date: v.string(), amount: v.number(), sender: v.string(), reference: v.string() })),
  },
  handler: async (ctx, args) => {
    const { batch } = await editable(ctx, args);
    if (args.rows.length > MAX_ROWS) throw new ConvexError("A period can hold up to 2,500 payments.");
    const rows = args.rows.map(bankRow);
    if (!rows.every((row) => validAmount(row.amount))) throw new ConvexError("Check the amounts in this file.");
    const ledger = await readLedger(ctx, batch);
    const members = ledger.members.map((m) => ({ id: m._id, code: m.code, name: m.name, household: m.household, due: m.due }));
    const { fresh, repeated, recorded } = bankImport(members, ledger.transfers, rows);
    const chosen = new Set(args.separate);
    const add = [...fresh, ...recorded.filter((r) => chosen.has(r.row)).map((r) => r.row)].sort((a, b) => a - b);
    if (!add.length) throw new ConvexError("Every row of this file is already in the period.");
    if (ledger.transfers.length + add.length > MAX_ROWS) {
      throw new ConvexError("A period can hold up to 2,500 payments. Start a new period for the rest.");
    }
    let row = ledger.transfers.length;
    for (const i of add) await ctx.db.insert("transfers", { batchId: batch._id, row: row++, ...rows[i] });
    const version = batch.version + 1;
    await ctx.db.patch("batches", batch._id, { version });
    await resolve(ctx, { ...batch, version }, version);
    return { added: add.length, repeated: repeated.length, held: recorded.length - (add.length - fresh.length) };
  },
});

/** Change what counts as a match. Raises the version and re-labels in the same transaction. */
export const setAssumptions = mutation({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()), assumptions: vAssumptions },
  handler: async (ctx, args) => {
    const { batch } = await requireBatch(ctx, args.batchId, args.demoToken);
    await limits.limit(ctx, "answer", { key: batch._id, throws: true });
    const slack = args.assumptions.tolerance ?? 0;
    if (!Number.isSafeInteger(slack) || slack < 0 || slack > MAX_TOLERANCE) {
      throw new ConvexError("Enter an allowed difference between 0.00 and 10,000.00.");
    }
    const assumptions = { ...args.assumptions, tolerance: slack || undefined };
    const version = batch.version + 1;
    await ctx.db.patch("batches", batch._id, { assumptions, version });
    await resolve(ctx, { ...batch, assumptions, version }, version);
  },
});

export const remove = mutation({
  args: { batchId: v.id("batches"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { batch, owner } = await requireBatch(ctx, args.batchId, args.demoToken);
    if (!owner) throw new ConvexError("Only the group's owner can delete a period.");
    await erase(ctx, batch);
  },
});

/** Delete a batch and every row that belongs to it: member list, transfers, labels, answers, reports. */
async function erase(ctx: MutationCtx, batch: Doc<"batches">): Promise<void> {
  for (const table of ["transfers", "transferLabels", "memberLabels", "answers", "solverRuns", "reports", "payerRequests"] as const) {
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
