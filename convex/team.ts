/**
 * Sharing a group. The owner creates a one-use link and passes it on. Whoever
 * opens it signs in with WorkOS and takes a seat: from then on they can open
 * the group's periods, record payments, answer questions and save reports
 * under their own name. Inviting, removing people, deleting a period and the
 * Google connection stay with the owner.
 *
 * The browser keeps the link's key. Only its digest is stored, as with the
 * payer links in ./transferRequests.ts.
 */
import { ConvexError, v } from "convex/values";
import { keyHash, validKey } from "../shared/payerLink";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireOrg, seat } from "./orgs";
import { limits } from "./solve";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const SEATS = 10;
const link = { invite: v.string(), key: v.string() };

/** Everyone with a seat sees who else has one. Only the owner sees open invitations. */
export const list = query({
  args: { orgId: v.id("orgs") },
  handler: async (ctx, { orgId }) => {
    const org = await ctx.db.get("orgs", orgId);
    const me = await seat(ctx, org);
    if (!org || !me) return null;
    const [seats, invites] = await Promise.all([
      ctx.db.query("treasurers").withIndex("by_org", (q) => q.eq("orgId", orgId)).take(SEATS),
      me.owner ? ctx.db.query("invites").withIndex("by_org", (q) => q.eq("orgId", orgId)).take(SEATS) : [],
    ]);
    return {
      owner: me.owner, ownerName: org.ownerName,
      treasurers: seats.map((s) => ({ _id: s._id, name: s.name, me: s.subject === me.id })),
      invites: invites.map((i) => ({ _id: i._id, expiresAt: i.expiresAt })),
    };
  },
});

export const invite = mutation({
  args: { orgId: v.id("orgs"), hash: v.string() },
  handler: async (ctx, { orgId, hash }) => {
    await requireOrg(ctx, orgId, true);
    if (!validKey(hash)) throw new ConvexError("Could not create the link.");
    await limits.limit(ctx, "invite", { key: orgId, throws: true });
    const now = Date.now();
    const [seats, open] = await Promise.all([
      ctx.db.query("treasurers").withIndex("by_org", (q) => q.eq("orgId", orgId)).take(SEATS),
      ctx.db.query("invites").withIndex("by_org", (q) => q.eq("orgId", orgId)).take(SEATS),
    ]);
    let waiting = 0;
    for (const old of open) {
      if (old.expiresAt <= now) await ctx.db.delete("invites", old._id);
      else waiting++;
    }
    if (seats.length + waiting >= SEATS) throw new ConvexError("A group can have up to 10 invited treasurers. Remove one first.");
    return await ctx.db.insert("invites", { orgId, keyHash: hash, expiresAt: now + WEEK });
  },
});

export const cancel = mutation({
  args: { inviteId: v.id("invites") },
  handler: async (ctx, { inviteId }) => {
    const row = await ctx.db.get("invites", inviteId);
    if (!row) return;
    await requireOrg(ctx, row.orgId, true);
    await ctx.db.delete("invites", inviteId);
  },
});

// The link is a single-purpose credential. It shows the group's name and
// nothing else until its holder signs in and accepts.
async function pending(ctx: QueryCtx, { invite, key }: { invite: string; key: string }) {
  if (!validKey(key) || invite.length > 64) return null;
  const id = ctx.db.normalizeId("invites", invite);
  const row = id && await ctx.db.get("invites", id);
  if (!row || row.keyHash !== await keyHash(key)) return null;
  const org = await ctx.db.get("orgs", row.orgId);
  return org && { row, org };
}

export const invitation = query({
  args: link,
  handler: async (ctx, args) => {
    const found = await pending(ctx, args);
    // The page counts down locally. Accepting enforces server time.
    return found ? { group: found.org.name, from: found.org.ownerName, expiresAt: found.row.expiresAt } : null;
  },
});

/** Take the seat. The link stops working in the same transaction. */
export const join = mutation({
  args: { ...link, name: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in to join this group.");
    const found = await pending(ctx, args);
    if (!found || found.row.expiresAt <= Date.now()) throw new ConvexError("This invitation is no longer valid. Ask the group's owner for a new link.");
    const { org, row } = found;
    // The owner opening their own link, or a second click, takes no extra seat.
    if (await seat(ctx, org)) return org._id;
    const name = args.name.replace(/\s+/g, " ").trim().slice(0, 80) || "Treasurer";
    await ctx.db.insert("treasurers", { orgId: org._id, subject: identity.subject, name });
    await ctx.db.delete("invites", row._id);
    await mirror(ctx, org, identity.subject);
    return org._id;
  },
});

/** The owner removes a treasurer, or a treasurer leaves. Their past decisions keep their name. */
export const remove = mutation({
  args: { seatId: v.id("treasurers") },
  handler: async (ctx, { seatId }) => {
    const row = await ctx.db.get("treasurers", seatId);
    const org = row && await ctx.db.get("orgs", row.orgId);
    const me = await seat(ctx, org);
    if (!row || !org || !me || !(me.owner || me.id === row.subject)) throw new ConvexError("Only the group's owner can remove a treasurer.");
    await ctx.db.delete("treasurers", seatId);
    await mirror(ctx, org, row.subject, true);
  },
});

async function mirror(ctx: MutationCtx, org: Doc<"orgs">, userId: string, remove?: boolean) {
  if (org.workosOrgId) await ctx.scheduler.runAfter(0, internal.orgs.enrol, { organisation: org.workosOrgId, userId, remove });
}
