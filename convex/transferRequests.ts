/** A treasurer can invite one reply about one payment. The link never grants
 * access to the board. Only an explicit answer from the treasurer changes it. */
import { ConvexError, v } from "convex/values";
import { cleanReply, keyHash, validKey } from "../shared/payerLink";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { openBatch, requireBatch } from "./orgs";
import { limits } from "./solve";

const owner = {
  batchId: v.id("batches"), demoToken: v.optional(v.string()), transferId: v.id("transfers"),
};
const link = { request: v.string(), key: v.string() };
const day = 24 * 60 * 60 * 1000;

// The live, owner-only subscription never returns key material.
export const current = query({
  args: owner,
  handler: async (ctx, args) => {
    if (!await openBatch(ctx, args.batchId, args.demoToken)) return null;
    const row = await ctx.db.query("payerRequests").withIndex("by_batch", (q) =>
      q.eq("batchId", args.batchId).eq("transferId", args.transferId)).unique();
    if (!row) return null;
    const { _id, expiresAt, batchVersion, reply, repliedAt } = row;
    return { _id, expiresAt, batchVersion, reply, repliedAt };
  },
});

export const create = mutation({
  args: { ...owner, batchVersion: v.number(), hash: v.string(), replace: v.optional(v.id("payerRequests")) },
  handler: async (ctx, args) => {
    const { batch } = await requireBatch(ctx, args.batchId, args.demoToken);
    const transfer = await ctx.db.get("transfers", args.transferId);
    if (!transfer || transfer.batchId !== batch._id || batch.version !== args.batchVersion) {
      throw new ConvexError("The batch changed. Check the payment again.");
    }
    if (!validKey(args.hash)) throw new ConvexError("Could not create the link.");
    await limits.limit(ctx, "payerLink", { key: batch._id, throws: true });
    const old = await ctx.db.query("payerRequests").withIndex("by_batch", (q) =>
      q.eq("batchId", batch._id).eq("transferId", transfer._id)).unique();
    if (old?._id !== args.replace || (old?.reply && old.batchVersion === batch.version)) {
      throw new ConvexError("This request changed. Check the latest reply first.");
    }
    const now = Date.now();
    const session = batch.demoSessionId && await ctx.db.get("demoSessions", batch.demoSessionId);
    const expiresAt = Math.min(now + day, session?.expiresAt ?? Infinity);
    if (expiresAt <= now) throw new ConvexError("Start a fresh demo to ask a question.");
    if (old) await ctx.db.delete("payerRequests", old._id);
    return await ctx.db.insert("payerRequests", {
      batchId: batch._id, transferId: transfer._id, batchVersion: batch.version,
      expiresAt, keyHash: args.hash,
    });
  },
});

export const revoke = mutation({
  args: { ...owner, requestId: v.id("payerRequests") },
  handler: async (ctx, args) => {
    await requireBatch(ctx, args.batchId, args.demoToken);
    const row = await ctx.db.get("payerRequests", args.requestId);
    if (row && !row.reply && row.batchId === args.batchId && row.transferId === args.transferId) {
      await ctx.db.delete("payerRequests", row._id);
    }
  },
});

// The payer presents a separate single-purpose credential. Only its current
// request is available, never the account, roster, payment or previous reply.
async function pending(ctx: QueryCtx, { request, key }: { request: string; key: string }) {
  if (!validKey(key) || request.length > 64) return null;
  const id = ctx.db.normalizeId("payerRequests", request);
  const row = id && await ctx.db.get("payerRequests", id);
  if (!row?.keyHash || row.keyHash !== await keyHash(key)) return null;
  const batch = await ctx.db.get("batches", row.batchId);
  if (!batch || row.batchVersion !== batch.version) return null;
  return { row, demo: !!batch.demoSessionId };
}

export const availability = query({
  args: link,
  handler: async (ctx, args) => {
    const match = await pending(ctx, args);
    // The payer's screen counts down locally. The write enforces server time.
    return match ? { expiresAt: match.row.expiresAt, demo: match.demo } : null;
  },
});

export const respond = mutation({
  args: { ...link, message: v.string() },
  handler: async (ctx, args) => {
    const status = await limits.limit(ctx, "payerReply");
    if (!status.ok) return "busy" as const;
    const reply = cleanReply(args.message);
    if (!reply) return "invalid" as const;
    const match = await pending(ctx, args);
    const now = Date.now();
    if (!match || match.row.expiresAt <= now) return "closed" as const;
    await ctx.db.patch("payerRequests", match.row._id, { keyHash: undefined, reply, repliedAt: now });
    return "saved" as const;
  },
});
