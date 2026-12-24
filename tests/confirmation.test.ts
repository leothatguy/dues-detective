import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { matchImpact, matchReason } from "../src/components/board/review";

const modules = import.meta.glob("../convex/**/*.ts");

async function demo() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  workflow.register(t);
  const demoToken = "confirmation-preview-test";
  const batchId = await t.mutation(api.batches.startDemo, { demoToken });
  const args = { batchId, demoToken };
  const read = async () => (await t.query(api.batches.board, args))!;
  const data = await read();
  const question = data.batch.question!;
  const transfer = data.transfers.find((row) => row._id === question.transferId)!;
  return { t, args, read, data, question, transfer };
}

describe("previewing a dues match", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("DAYTONA_API_KEY", undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([2, 3])("shows exactly the changes saved for the household of %i", async (size) => {
    const { t, args, read, data, question, transfer } = await demo();
    const choice = question.options.find((o) => o.memberIds.length === size)!;
    expect(matchReason(transfer.mark?.evidence, question.options, question.exact, transfer.amount)).toContain("105.00");
    const preview = matchImpact(data, transfer, choice);
    expect(preview?.changes).toHaveLength(3);
    expect((await read()).answers).toHaveLength(0);

    await t.mutation(api.answers.give, { ...args, kind: "confirm", transferId: transfer._id, memberIds: choice.memberIds });
    const saved = await read();
    const before = new Map(data.members.map((m) => [m._id, m.mark?.label]));
    expect(preview?.changes).toEqual(saved.members
      .filter((m) => before.get(m._id) !== m.mark?.label)
      .map((m) => ({ id: m._id, name: m.name, status: m.mark?.label })));
    await t.mutation(api.answers.undo, { demoToken: args.demoToken, answerId: saved.answers[0]._id });
    expect((await read()).members.map((m) => m.mark?.label)).toEqual(data.members.map((m) => m.mark?.label));
  });

  it("avoids presenting a sample ledger as a guaranteed outcome", async () => {
    const { data, question, transfer } = await demo();
    const choice = question.options[0];
    data.batch.ledgers = 3;
    expect(matchImpact(data, transfer, choice)).toEqual({ settles: choice.settles });
    question.exact = false;
    expect(matchImpact(data, transfer, choice)).toBeUndefined();
  });

  it("withholds predictions for ruled out choices and unrelated transfers", async () => {
    const { data, question, transfer } = await demo();
    const other = data.transfers.find((t) => t._id !== transfer._id && t.mark?.label === "needsQuestion")!;
    const choice = question.options[0];
    expect(matchImpact(data, other, choice)).toBeUndefined();
    transfer.mark!.options.forEach((o) => { o.possible = false; });
    expect(matchImpact(data, transfer, choice)).toBeUndefined();
  });

  it("distinguishes missing references, part payments and incomplete checks", () => {
    const option = { memberIds: [], part: true };
    expect(matchReason("none", [option], true, 3500)).toMatch(/reference doesn’t identify/i);
    expect(matchReason("partName", [option], true, 3500)).toMatch(/part payment/i);
    expect(matchReason("partName", [option], false, 3500)).toMatch(/couldn’t verify/i);
  });
});
