/**
 * Answers: decisions about payments already in the batch.
 *
 * An answer says "this transfer is for these members", "it is not for this
 * member" or "it is not dues". Storing it, raising the batch version and
 * re-labelling every transfer and member happen in ONE transaction, so nobody
 * ever sees an answer without its consequences, and a slow solver run for an
 * older version is rejected (see recordRun in ./solve.ts).
 * Answers are never deleted: undo marks them, and the activity list shows both.
 */
import { ConvexError, v } from "convex/values";
import { explainDecision } from "../shared/explanation";
import { mutation } from "./_generated/server";
import { requireBatch } from "./orgs";
import { MAX_ROWS, vAnswerKind } from "./schema";
import { limits, resolve } from "./solve";

export const give = mutation({
  args: {
    batchId: v.id("batches"), demoToken: v.optional(v.string()),
    transferId: v.id("transfers"), kind: vAnswerKind,
    memberIds: v.array(v.id("members")), note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { batch, actor } = await requireBatch(ctx, args.batchId, args.demoToken);
    await limits.limit(ctx, "answer", { key: batch._id, throws: true });
    const transfer = await ctx.db.get("transfers", args.transferId);
    if (!transfer || transfer.batchId !== batch._id) throw new ConvexError("That transfer is not in this batch.");
    if (args.kind === "notDues" ? args.memberIds.length !== 0 : args.kind === "ruleOut" ? args.memberIds.length !== 1 : args.memberIds.length < 1) {
      throw new ConvexError("Pick who the transfer is for.");
    }
    if (new Set(args.memberIds).size !== args.memberIds.length) throw new ConvexError("Select each member only once.");
    let due = 0;
    for (const id of args.memberIds) {
      const member = await ctx.db.get("members", id);
      if (!member || member.rosterId !== batch.rosterId) throw new ConvexError("That member is not on this batch's list.");
      due += member.due;
    }
    if (args.kind === "confirm" && transfer.amount > due + (batch.assumptions.tolerance ?? 0)) {
      throw new ConvexError("The transfer exceeds the selected dues. Review who else the payment covers.");
    }
    // A new decision about a transfer replaces the earlier one (rule-outs add up).
    if (args.kind !== "ruleOut") {
      const earlier = await ctx.db.query("answers").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS);
      for (const a of earlier) {
        if (a.transferId === args.transferId && a.undoneAt === undefined) await ctx.db.patch("answers", a._id, { undoneAt: Date.now() });
      }
    }
    const version = batch.version + 1;
    const answerId = await ctx.db.insert("answers", {
      batchId: batch._id, transferId: args.transferId, kind: args.kind, memberIds: args.memberIds,
      note: args.note?.trim().slice(0, 280) || undefined, by: actor.id, byName: actor.name, atVersion: version,
    });
    await ctx.db.patch("batches", batch._id, { version });
    const result = await resolve(ctx, { ...batch, version }, version);
    if (batch.complete && batch.solvedVersion === batch.version && result.solution.stats.complete) {
      const explanation = explainDecision(result, args.transferId, version);
      if (explanation) await ctx.db.patch("answers", answerId, { explanation });
    }
    return version;
  },
});

export const undo = mutation({
  args: { answerId: v.id("answers"), demoToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const answer = await ctx.db.get("answers", args.answerId);
    if (!answer) throw new ConvexError("That answer no longer exists.");
    const { batch } = await requireBatch(ctx, answer.batchId, args.demoToken);
    if (answer.undoneAt !== undefined) return batch.version;
    await limits.limit(ctx, "answer", { key: batch._id, throws: true });
    const version = batch.version + 1;
    await ctx.db.patch("answers", answer._id, { undoneAt: Date.now() });
    await ctx.db.patch("batches", batch._id, { version });
    await resolve(ctx, { ...batch, version }, version);
    return version;
  },
});
