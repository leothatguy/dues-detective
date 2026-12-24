/**
 * Who may see what, and the groups (organisations) treasurers create.
 *
 * Sign-in is WorkOS AuthKit: the browser holds a WorkOS session, Convex checks
 * its token (see auth.config.ts) and `identity.subject` is the WorkOS user id.
 * Each group is also created as a WorkOS organisation with the treasurer as
 * admin, so the second reviewer can be invited through WorkOS in Week 3.
 *
 * A demo batch has no owner. It belongs to whoever holds its random token.
 */
import { ConvexError, v } from "convex/values";
import { collections } from "../shared/collections";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { MAX_ROWS } from "./schema";
import { env, internalAction, internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";

export type Actor = { id: string; name: string };
type Ctx = QueryCtx | MutationCtx;

/** The batch, if this caller may open it. Null otherwise: never leak whether it exists. */
export async function openBatch(
  ctx: Ctx, batchId: Id<"batches">, demoToken: string | undefined,
): Promise<{ batch: Doc<"batches">; actor: Actor } | null> {
  const batch = await ctx.db.get("batches", batchId);
  if (!batch) return null;
  if (batch.demoSessionId) {
    const session = await ctx.db.get("demoSessions", batch.demoSessionId);
    if (!session || !demoToken || session.token !== demoToken) return null;
    return { batch, actor: { id: "demo:" + session._id, name: "Demo visitor" } };
  }
  const identity = await ctx.auth.getUserIdentity();
  const org = batch.orgId ? await ctx.db.get("orgs", batch.orgId) : null;
  if (!identity || !org || org.ownerSubject !== identity.subject) return null;
  return { batch, actor: { id: identity.subject, name: org.ownerName } };
}

export async function requireBatch(ctx: Ctx, batchId: Id<"batches">, demoToken: string | undefined) {
  const found = await openBatch(ctx, batchId, demoToken);
  if (!found) throw new ConvexError("You do not have access to this batch, or it has been deleted.");
  return found;
}

export async function requireOrg(ctx: Ctx, orgId: Id<"orgs">): Promise<Doc<"orgs">> {
  const identity = await ctx.auth.getUserIdentity();
  const org = await ctx.db.get("orgs", orgId);
  if (!identity || !org || org.ownerSubject !== identity.subject) {
    throw new ConvexError("Sign in as this group's treasurer first.");
  }
  return org;
}

/** The signed-in treasurer's groups, each with its batches. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const orgs = await ctx.db.query("orgs").withIndex("by_owner", (q) => q.eq("ownerSubject", identity.subject)).take(MAX_ROWS);
    return Promise.all(orgs.map(async (org) => ({
      ...org,
      batches: await ctx.db.query("batches").withIndex("by_org", (q) => q.eq("orgId", org._id)).order("desc").take(MAX_ROWS),
    })));
  },
});

export const create = mutation({
  args: { name: v.string(), ownerName: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in to create a group.");
    const name = args.name.trim().slice(0, 80);
    if (!name) throw new ConvexError("Give the group a name.");
    const orgId = await ctx.db.insert("orgs", {
      name, ownerSubject: identity.subject, ownerName: args.ownerName.trim().slice(0, 80) || "Treasurer",
    });
    await ctx.scheduler.runAfter(0, internal.orgs.provision, { orgId, name, userId: identity.subject });
    return orgId;
  },
});

// A second tab must not create another file while Google is handling the first.
// Let a new attempt through if the action was interrupted before it could finish.
function checkSheetIdle(org: Doc<"orgs">) {
  if (org.sheetCreationStartedAt !== undefined && Date.now() - org.sheetCreationStartedAt < 10 * 60_000) {
    throw new ConvexError("A sheet is already being created for this group.");
  }
}

export const beginSheetCreation = internalMutation({
  args: { orgId: v.id("orgs") },
  handler: async (ctx, { orgId }) => {
    const org = await requireOrg(ctx, orgId);
    if (!org.sheetConnected) throw new ConvexError("Connect Google first.");
    if (org.sheetId) return { existing: org.sheetId } as const;
    checkSheetIdle(org);
    const startedAt = Date.now();
    await ctx.db.patch("orgs", orgId, { sheetCreationStartedAt: startedAt });
    return { name: org.name, startedAt } as const;
  },
});

export const finishSheetCreation = internalMutation({
  args: { orgId: v.id("orgs"), startedAt: v.number(), sheetId: v.optional(v.string()) },
  handler: async (ctx, { orgId, startedAt, sheetId }) => {
    const org = await requireOrg(ctx, orgId);
    if (org.sheetCreationStartedAt !== startedAt || org.sheetId) return org.sheetId;
    await ctx.db.patch("orgs", orgId, { sheetId, sheetCreationStartedAt: undefined });
    return sheetId;
  },
});

/** Point report tabs at a Google Sheet the treasurer owns. */
export const setSheet = mutation({
  args: { orgId: v.id("orgs"), sheetUrl: v.string() },
  handler: async (ctx, args) => {
    const org = await requireOrg(ctx, args.orgId);
    checkSheetIdle(org);
    const id = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(args.sheetUrl)?.[1] ?? (/^[a-zA-Z0-9_-]{20,}$/.test(args.sheetUrl.trim()) ? args.sheetUrl.trim() : null);
    if (!id) throw new ConvexError("Paste the full link to a Google Sheet.");
    await ctx.db.patch("orgs", org._id, { sheetId: id, sheetCreationStartedAt: undefined });
  },
});

/** Create the matching WorkOS organisation and make the treasurer its admin. */
export const provision = internalAction({
  args: { orgId: v.id("orgs"), name: v.string(), userId: v.string() },
  handler: async (ctx, args) => {
    const key = env.WORKOS_API_KEY;
    if (!key) return;
    const call = async (path: string, body: unknown) => {
      const res = await fetch("https://api.workos.com" + path, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `${args.orgId}:${path}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`WorkOS ${path} ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return (await res.json()) as { id: string };
    };
    const organisation = await call("/organizations", { name: args.name, external_id: args.orgId });
    await call("/user_management/organization_memberships", {
      user_id: args.userId, organization_id: organisation.id, role_slug: "admin",
    });
    await ctx.runMutation(internal.orgs.linked, { orgId: args.orgId, workosOrgId: organisation.id });
  },
});

export const linked = internalMutation({
  args: { orgId: v.id("orgs"), workosOrgId: v.optional(v.string()), sheetConnected: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get("orgs", args.orgId))) return;
    const patch: Partial<Doc<"orgs">> = {};
    if (args.workosOrgId !== undefined) patch.workosOrgId = args.workosOrgId;
    if (args.sheetConnected !== undefined) patch.sheetConnected = args.sheetConnected;
    await ctx.db.patch("orgs", args.orgId, patch);
  },
});

export const get = query({
  args: { orgId: v.id("orgs") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const org = await ctx.db.get("orgs", args.orgId);
    return identity && org && org.ownerSubject === identity.subject ? org : null;
  },
});

/** Call only after authorizing the batch. All three views use the same marks. */
export async function readLedger(ctx: QueryCtx, batch: Doc<"batches">) {
  const batchId = batch._id;
  const [members, labels, transfers, marks, run] = await Promise.all([
    ctx.db.query("members").withIndex("by_roster", (q) => q.eq("rosterId", batch.rosterId)).take(MAX_ROWS),
    ctx.db.query("memberLabels").withIndex("by_batch", (q) => q.eq("batchId", batchId)).take(MAX_ROWS),
    ctx.db.query("transfers").withIndex("by_batch", (q) => q.eq("batchId", batchId)).take(MAX_ROWS),
    ctx.db.query("transferLabels").withIndex("by_batch", (q) => q.eq("batchId", batchId)).take(MAX_ROWS),
    ctx.db.query("solverRuns").withIndex("by_batch", (q) => q.eq("batchId", batchId)).order("desc").first(),
  ]);
  const memberLabels = new Map(labels.map((l) => [l.memberId, l]));
  const transferLabels = new Map(marks.map((l) => [l.transferId, l]));
  return {
    batch, run,
    members: members.map((m) => ({ ...m, mark: memberLabels.get(m._id) ?? null })),
    transfers: transfers.map((t) => ({ ...t, mark: transferLabels.get(t._id) ?? null })),
  };
}

/** Read one period at a time. The group list stays light and older batches
 * work without a report, migration or recomputing their matches. */
export const collection = query({
  args: { orgId: v.id("orgs"), batchId: v.id("batches"), member: v.optional(v.string()) },
  handler: async (ctx, { orgId, batchId, member }) => {
    await requireOrg(ctx, orgId);
    const batch = await ctx.db.get("batches", batchId);
    if (!batch || batch.orgId !== orgId) return null;
    const ledger = await readLedger(ctx, batch);
    const { totals, balances, disputed } = collections(ledger);

    // Show each matching record separately. A code can be reused by another
    // household in a later upload, and the same name can occur twice.
    const term = member?.trim().toLowerCase();
    const matches = term ? ledger.members.filter((m) =>
      m.code.toLowerCase() === term || m.name.toLowerCase().includes(term)) : [];
    const rows = matches.slice(0, 5).map((m) => ({
      id: m._id, code: m.code, name: m.name, household: m.household,
      due: m.due, balance: balances.get(m._id) ?? null,
    }));
    return { totals, disputed, rows, matchCount: matches.length };
  },
});
