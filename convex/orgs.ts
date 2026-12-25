/**
 * Who may see what, and the groups (organisations) treasurers create.
 *
 * Sign-in is WorkOS AuthKit: the browser holds a WorkOS session, Convex checks
 * its token (see auth.config.ts) and `identity.subject` is the WorkOS user id.
 * Each group is also a WorkOS organisation. Its owner is the admin, and every
 * treasurer the owner invites (./team.ts) becomes a member of it, so a group's
 * dues can be shared without sharing a password.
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

/** The caller's seat in a group: the owner who created it, or a treasurer the owner invited. */
export async function seat(ctx: Ctx, org: Doc<"orgs"> | null): Promise<(Actor & { owner: boolean }) | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || !org) return null;
  if (org.ownerSubject === identity.subject) return { id: identity.subject, name: org.ownerName, owner: true };
  const invited = await ctx.db.query("treasurers")
    .withIndex("by_org", (q) => q.eq("orgId", org._id).eq("subject", identity.subject)).unique();
  return invited && { id: identity.subject, name: invited.name, owner: false };
}

/** The batch, if this caller may open it. Null otherwise: never leak whether it exists. */
export async function openBatch(
  ctx: Ctx, batchId: Id<"batches">, demoToken: string | undefined,
): Promise<{ batch: Doc<"batches">; actor: Actor; owner: boolean } | null> {
  const batch = await ctx.db.get("batches", batchId);
  if (!batch) return null;
  if (batch.demoSessionId) {
    const session = await ctx.db.get("demoSessions", batch.demoSessionId);
    if (!session || !demoToken || session.token !== demoToken) return null;
    return { batch, actor: { id: "demo:" + session._id, name: "Demo visitor" }, owner: true };
  }
  const who = await seat(ctx, batch.orgId ? await ctx.db.get("orgs", batch.orgId) : null);
  return who && { batch, actor: { id: who.id, name: who.name }, owner: who.owner };
}

export async function requireBatch(ctx: Ctx, batchId: Id<"batches">, demoToken: string | undefined) {
  const found = await openBatch(ctx, batchId, demoToken);
  if (!found) throw new ConvexError("You do not have access to this batch, or it has been deleted.");
  return found;
}

/** Any treasurer of the group may work on its dues. Who is in the group and
 * where its reports go stay with the owner (`ownerOnly`). */
export async function requireOrg(ctx: Ctx, orgId: Id<"orgs">, ownerOnly = false): Promise<Doc<"orgs">> {
  const org = await ctx.db.get("orgs", orgId);
  const who = await seat(ctx, org);
  if (!org || !who) throw new ConvexError("Sign in as this group's treasurer first.");
  if (ownerOnly && !who.owner) throw new ConvexError("Only the group's owner can change this.");
  return org;
}

const workos = async (key: string, method: string, path: string, body?: unknown, once?: string) => {
  const res = await fetch("https://api.workos.com" + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(once ? { "Idempotency-Key": once } : {}) },
  });
  if (!res.ok) throw new Error(`WorkOS ${method} ${path.split("?")[0]} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as { id?: string; data?: { id: string }[] }) : null;
};
const MEMBERSHIPS = "/user_management/organization_memberships";

/** Create the matching WorkOS organisation and make the treasurer its admin. */
export const provision = internalAction({
  args: { orgId: v.id("orgs"), name: v.string(), userId: v.string() },
  handler: async (ctx, args) => {
    const key = env.WORKOS_API_KEY;
    if (!key) return;
    const call = (path: string, body: unknown) => workos(key, "POST", path, body, `${args.orgId}:${path}`);
    const organisation = await call("/organizations", { name: args.name, external_id: args.orgId });
    await call(MEMBERSHIPS, { user_id: args.userId, organization_id: organisation!.id, role_slug: "admin" });
    await ctx.runMutation(internal.orgs.linked, { orgId: args.orgId, workosOrgId: organisation!.id! });
  },
});

/** Keep WorkOS in step with a seat: an invited treasurer joins the group's organisation, and leaves it when removed. */
export const enrol = internalAction({
  args: { organisation: v.string(), userId: v.string(), remove: v.optional(v.boolean()) },
  handler: async (_ctx, { organisation, userId, remove }) => {
    const key = env.WORKOS_API_KEY;
    if (!key) return;
    if (!remove) return void (await workos(key, "POST", MEMBERSHIPS, { user_id: userId, organization_id: organisation }));
    const held = await workos(key, "GET", `${MEMBERSHIPS}?user_id=${encodeURIComponent(userId)}&organization_id=${encodeURIComponent(organisation)}`);
    for (const membership of held?.data ?? []) await workos(key, "DELETE", `${MEMBERSHIPS}/${membership.id}`);
  },
});

/** The signed-in treasurer's groups, owned or shared, each with its batches. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const [owned, seats] = await Promise.all([
      ctx.db.query("orgs").withIndex("by_owner", (q) => q.eq("ownerSubject", identity.subject)).take(MAX_ROWS),
      ctx.db.query("treasurers").withIndex("by_subject", (q) => q.eq("subject", identity.subject)).take(MAX_ROWS),
    ]);
    const shared = await Promise.all(seats.map((s) => ctx.db.get("orgs", s.orgId)));
    const groups = [...owned.map((org) => ({ org, owner: true })), ...shared.flatMap((org) => (org ? [{ org, owner: false }] : []))];
    return Promise.all(groups.map(async ({ org, owner }) => ({
      ...org, owner,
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
    const org = await requireOrg(ctx, orgId, true);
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
    const org = await requireOrg(ctx, orgId, true);
    if (org.sheetCreationStartedAt !== startedAt || org.sheetId) return org.sheetId;
    await ctx.db.patch("orgs", orgId, { sheetId, sheetCreationStartedAt: undefined });
    return sheetId;
  },
});

/** Point report tabs at a Google Sheet the treasurer owns. */
export const setSheet = mutation({
  args: { orgId: v.id("orgs"), sheetUrl: v.string() },
  handler: async (ctx, args) => {
    const org = await requireOrg(ctx, args.orgId, true);
    checkSheetIdle(org);
    const id = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(args.sheetUrl)?.[1] ?? (/^[a-zA-Z0-9_-]{20,}$/.test(args.sheetUrl.trim()) ? args.sheetUrl.trim() : null);
    if (!id) throw new ConvexError("Paste the full link to a Google Sheet.");
    await ctx.db.patch("orgs", org._id, { sheetId: id, sheetCreationStartedAt: undefined });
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
    const org = await ctx.db.get("orgs", args.orgId);
    const who = await seat(ctx, org);
    return org && who ? { ...org, owner: who.owner } : null;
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
