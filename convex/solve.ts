/**
 * Solving a batch, and the durable workflow that cross-checks each solve.
 *
 * 1. `resolve` runs the TypeScript engine (./matching.ts) INSIDE the mutation
 *    that stored the answer, so the board updates in the same transaction and
 *    every open browser sees it at once.
 * 2. `crossCheck` is a Convex workflow: it waits for answers to settle, sends
 *    the non-trivial groups to an exact CP-SAT solver in a Daytona sandbox
 *    (./daytona.ts), and stores the result only if `batches.version` has not
 *    moved. A slow sandbox can never overwrite a newer answer.
 */
import { MINUTE, HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { start, WorkflowManager } from "@convex-dev/workflow";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, type MutationCtx } from "./_generated/server";
import { solvePayments } from "../shared/instalments";
import { solverJobs, type Answer, type Solution } from "./matching";
import { MAX_ROWS, vVerdict } from "./schema";

export const workflow = new WorkflowManager(components.workflow);
export const limits = new RateLimiter(components.rateLimiter, {
  startDemo: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 60 }, // all visitors together
  answer: { kind: "token bucket", rate: 40, period: MINUTE, capacity: 40 }, // per batch
  payerLink: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 20 },
  payerReply: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 120 },
  upload: { kind: "token bucket", rate: 10, period: HOUR, capacity: 10 }, // per treasurer
  invite: { kind: "token bucket", rate: 20, period: HOUR, capacity: 20 }, // per group
  sandbox: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 20 }, // Daytona quota
  sheetReport: { kind: "fixed window", rate: 40, period: HOUR }, // Google Sheets quota
});

/** Wait for answers to settle, run CP-SAT in a sandbox, keep the result only if still current. */
export const crossCheck = workflow
  .define({ args: { batchId: v.id("batches"), version: v.number() } })
  .handler(async (step, args): Promise<void> => {
    await step.sleep(900);
    const job = await step.runMutation(internal.solve.beginRun, args);
    if (!job) return; // a newer answer arrived, the sandbox is switched off, or nothing needs checking
    try {
      const verdict = await step.runAction(internal.daytona.crossCheck, { groups: job.groups }, {
        retry: { maxAttempts: 2, initialBackoffMs: 1500, base: 2 },
      });
      await step.runMutation(internal.solve.recordRun, { runId: job.runId, verdict });
    } catch (error) {
      await step.runMutation(internal.solve.recordRun, { runId: job.runId, failure: String(error).split("\n")[0].slice(0, 200) });
    }
  });

async function load(ctx: MutationCtx, batch: Doc<"batches">) {
  const [members, transfers, answers] = await Promise.all([
    ctx.db.query("members").withIndex("by_roster", (q) => q.eq("rosterId", batch.rosterId)).take(MAX_ROWS),
    ctx.db.query("transfers").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS),
    ctx.db.query("answers").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS + 1),
  ]);
  if (answers.length > MAX_ROWS) throw new ConvexError("This batch has reached the limit of 2,500 recorded decisions.");
  const live: Answer[] = answers.filter((a) => a.undoneAt === undefined).map((a) =>
    a.kind === "confirm" ? { kind: "confirm", transferId: a.transferId, memberIds: a.memberIds }
    : a.kind === "ruleOut" ? { kind: "ruleOut", transferId: a.transferId, memberId: a.memberIds[0] }
    : { kind: "notDues", transferId: a.transferId });
  const { solution, credits } = solvePayments({
    members: members.map((m) => ({ id: m._id, code: m.code, name: m.name, household: m.household, due: m.due })),
    transfers: transfers.map((t) => ({ id: t._id, date: t.date, amount: t.amount, sender: t.sender, reference: t.reference })),
    assumptions: batch.assumptions,
    answers: live,
    nodeBudget: 150_000,
  });
  return { members, transfers, solution, credits };
}

const STORED_OPTIONS = 24;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Re-label the batch at `version`. Called from the mutation that changed it,
 * so the answer and its consequences commit together.
 */
export async function resolve(ctx: MutationCtx, batch: Doc<"batches">, version: number, first = false) {
  const { solution, members, transfers, credits } = await load(ctx, batch);
  const oldT = new Map((await ctx.db.query("transferLabels").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS)).map((l) => [l.transferId as string, l]));
  const oldM = new Map((await ctx.db.query("memberLabels").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS)).map((l) => [l.memberId as string, l]));

  for (const t of solution.transfers) {
    // Keep the options the two ledgers use and the possible ones first, so a cap never hides them.
    const order = t.options.map((_, i) => i).sort((x, y) => rank(t, x) - rank(t, y));
    const kept = order.slice(0, STORED_OPTIONS);
    const next = {
      batchId: batch._id, transferId: t.transferId as Id<"transfers">, label: t.label, evidence: t.evidence,
      why: t.why, group: t.group ?? undefined, checked: t.checked,
      options: kept.map((i) => ({ ...t.options[i], memberIds: t.options[i].memberIds as Id<"members">[] })),
      optionCount: t.options.length,
      ledgerA: t.ledgerA === null ? undefined : kept.indexOf(t.ledgerA),
      ledgerB: t.ledgerB === null ? undefined : kept.indexOf(t.ledgerB),
    };
    const old = oldT.get(t.transferId);
    if (!old) await ctx.db.insert("transferLabels", next);
    else if (!same(strip(old), next)) await ctx.db.replace("transferLabels", old._id, next);
  }
  for (const m of solution.members) {
    const next = {
      batchId: batch._id, memberId: m.memberId as Id<"members">, label: m.label, why: m.why,
      confirmedTotal: credits.get(m.memberId),
      paidBy: (m.paidBy ?? undefined) as Id<"transfers"> | undefined, checked: m.checked, ledgerA: m.ledgerA, ledgerB: m.ledgerB,
    };
    const old = oldM.get(m.memberId);
    if (!old) await ctx.db.insert("memberLabels", next);
    else if (!same(strip(old), next)) await ctx.db.replace("memberLabels", old._id, next);
  }

  const q = solution.question;
  const unclear = solution.groups.filter((g) => g.unclear);
  await ctx.db.patch("batches", batch._id, {
    solvedVersion: version,
    complete: solution.stats.complete,
    ledgers: unclear.length && unclear.every((g) => g.ledgers !== null) ? Math.max(...unclear.map((g) => g.ledgers!)) : undefined,
    question: q ? {
      transferId: q.transferId as Id<"transfers">, settlesAtLeast: q.settlesAtLeast, unclearTransfers: q.unclearTransfers, exact: q.exact,
      options: q.options.slice(0, STORED_OPTIONS).map((o) => ({ ...o, memberIds: o.memberIds as Id<"members">[] })),
    } : undefined,
    ...(first ? { unclearAtStart: solution.transfers.filter((t) => t.label === "needsQuestion").length } : {}),
  });
  if (solution.groups.length) await start(ctx, internal.solve.crossCheck, { batchId: batch._id, version });
  return { oldT, oldM, solution, members, transfers, credits };
}

function rank(t: Solution["transfers"][number], i: number): number {
  return i === t.ledgerA || i === t.ledgerB ? 0 : t.options[i].possible === true ? 1 : t.options[i].possible === null ? 2 : 3;
}
function strip<T extends { _id: unknown; _creationTime: number }>(doc: T) {
  const { _id, _creationTime, ...rest } = doc;
  void _id; void _creationTime;
  return rest;
}

export const beginRun = internalMutation({
  args: { batchId: v.id("batches"), version: v.number() },
  handler: async (ctx, args) => {
    const batch = await ctx.db.get("batches", args.batchId);
    if (!batch || batch.version !== args.version) return null; // only the newest version is worth a sandbox
    const skip = async (detail: string) => {
      await ctx.db.insert("solverRuns", { batchId: batch._id, batchVersion: args.version, status: "skipped", detail });
      return null;
    };
    if (!env.DAYTONA_API_KEY) return skip("No sandbox key is set, so labels come from the TypeScript check alone.");
    const { ok } = await limits.limit(ctx, "sandbox");
    if (!ok) return skip("The sandbox is busy. Labels come from the TypeScript check alone.");
    const { solution } = await load(ctx, batch);
    const groups = solverJobs(solution).map((g) => g.job);
    if (!groups.length) return null;
    const runId = await ctx.db.insert("solverRuns", { batchId: batch._id, batchVersion: args.version, status: "running" });
    return { runId, groups };
  },
});

export const recordRun = internalMutation({
  args: { runId: v.id("solverRuns"), verdict: v.optional(vVerdict), failure: v.optional(v.string()) },
  handler: async (ctx, { runId, verdict, failure }) => {
    const run = await ctx.db.get("solverRuns", runId);
    if (!run) return;
    const batch = await ctx.db.get("batches", run.batchId);
    if (!batch) return void (await ctx.db.delete("solverRuns", runId));
    // The version check: an answer given while the sandbox was working wins.
    if (batch.version !== run.batchVersion) return void (await ctx.db.patch("solverRuns", runId, { status: "stale", detail: "A newer answer arrived while the solver was running." }));
    if (!verdict) return void (await ctx.db.patch("solverRuns", runId, { status: "failed", detail: failure ?? "The solver did not answer." }));

    const { solution } = await load(ctx, batch);
    const groups = solverJobs(solution);
    const key = (m: readonly string[]) => m.join(",");
    let farthest = 0, tDocs: Map<string, Doc<"transferLabels">> | null = null, mDocs: Map<string, Doc<"memberLabels">> | null = null;
    for (let g = 0; g < groups.length && g < verdict.groups.length; g++) {
      const { group, rows, ids } = groups[g], said = verdict.groups[g];
      farthest += said.differ;
      if (said.conflict || group.ledgers !== null) continue;
      // The group was too large to list in the transaction: take the solver's facts and its second ledger.
      tDocs ??= new Map((await ctx.db.query("transferLabels").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS)).map((l) => [l.transferId as string, l]));
      mDocs ??= new Map((await ctx.db.query("memberLabels").withIndex("by_batch", (q) => q.eq("batchId", batch._id)).take(MAX_ROWS)).map((l) => [l.memberId as string, l]));
      for (let k = 0; k < rows.length; k++) {
        const doc = tDocs.get(rows[k].transferId);
        if (!doc) continue;
        const fact = new Map(rows[k].options.map((o, j) => [key(o.memberIds), said.possible[k]?.[j] ?? null]));
        const options = doc.options.map((o) => ({ ...o, possible: fact.get(key(o.memberIds)) ?? o.possible }));
        const open = said.possible[k].filter(Boolean).length;
        const b = doc.options.findIndex((o) => key(o.memberIds) === key(rows[k].options[said.b[k]]?.memberIds ?? ["?"]));
        await ctx.db.patch("transferLabels", doc._id, {
          options, checked: true, ledgerB: b >= 0 ? b : doc.ledgerB,
          label: open === 1 && doc.label === "needsQuestion" ? "placed" : doc.label,
        });
      }
      for (let m = 0; m < ids.length; m++) {
        const doc = mDocs.get(ids[m]), label = said.labels[m];
        if (doc && !doc.checked && (label === "paid" || label === "partPaid" || label === "unpaid" || label === "depends")) {
          await ctx.db.patch("memberLabels", doc._id, { label, checked: true });
        }
      }
    }
    await ctx.db.patch("solverRuns", runId, {
      status: verdict.disagreements.length ? "disagreed" : "agreed",
      ms: verdict.ms, checks: verdict.checks, farthest,
      detail: verdict.disagreements.slice(0, 3).join(" ") || undefined,
    });
  },
});
