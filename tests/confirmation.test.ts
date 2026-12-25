import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { getConvexSize } from "convex/values";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { reportSnapshot } from "../shared/collections";
import { MatchSummary } from "../src/components/board/MatchReview";
import { MatchChooser } from "../src/components/board/MatchChooser";
import { Ledgers } from "../src/components/board/Ledgers";
import { Question, LatestAnswer } from "../src/components/board/Question";
import { Activity } from "../src/components/board/Activity";
import { Board, type BoardData } from "../src/components/board/context";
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

async function club(names: string[], payments: [string, number][], due = 1000) {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  workflow.register(t);
  const owner = t.withIdentity({ subject: "treasurer" });
  const orgId = await t.run((ctx) => ctx.db.insert("orgs", {
    ownerName: "Avery", name: "Club", ownerSubject: "treasurer",
  }));
  const batchId = await owner.mutation(api.batches.createFromUpload, {
    orgId, name: "Club", period: "November",
    members: names.map((name, i) => ({ name, household: name.split(" ").pop()!, code: "P" + i, due })),
    transfers: payments.map(([reference, amount]) => ({ amount, reference, date: "2026-11-05", sender: "" })),
  });
  const read = async () => (await owner.query(api.batches.board, { batchId }))!;
  const data = await read();
  const confirm = (row: number, ...members: number[]) => owner.mutation(api.answers.give, {
    batchId, transferId: data.transfers[row]._id, kind: "confirm", memberIds: members.map((i) => data.members[i]._id),
  });
  return { t, owner, batchId, read, confirm };
}

function renderBoard(data: BoardData, children: ReactElement) {
  const value = {
    data, statement: reportSnapshot(data), token: undefined, busy: false,
    member: new Map(data.members.map((m) => [m._id, m])),
    transfer: new Map(data.transfers.map((t) => [t._id, t])),
    answer: vi.fn(), undo: vi.fn(), withWrite: vi.fn(),
  };
  return renderToStaticMarkup(createElement(Board.Provider, { value }, children));
}

function activity(data: BoardData) {
  return renderBoard(data, createElement(Activity));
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

  it("keeps the fictional reply out of uploads and incomplete or disputed checks", async () => {
    const { data, question } = await demo();
    const render = (board: BoardData) => renderBoard(board, createElement(Question, { options: question.options }));
    expect(render(data)).toContain("Read sample reply");
    expect(render({ ...data, isDemo: false })).not.toContain("Read sample reply");
    expect(render({ ...data, batch: { ...data.batch, complete: false } })).not.toContain("Read sample reply");
    const run = { batchVersion: data.batch.version, status: "disagreed" } as BoardData["run"];
    expect(render({ ...data, run })).not.toContain("Read sample reply");
    expect(renderBoard(data, createElement(Ledgers))).toContain("70.00 is still due in both options");
    expect(renderBoard({ ...data, run }, createElement(Ledgers))).not.toContain("due in both options");
  });

  it("keeps review optional and explains the source of suggested dues before a decision", async () => {
    const { data, question } = await demo();
    const html = renderBoard(data, createElement(Question, { options: question.options }));
    for (const text of ["Suggested matches", "Dues from your member list", "Confirm", "Review", "Ask the payer", "Compare outcomes"]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("If you confirm");
  });

  it("keeps the payer question and manual choice close when many combinations fit", async () => {
    const names = ["Alex", "Brooke", "Cole", "Dee", "Emil", "Fay", "Gray"].map((first) => first + " Pike");
    const { read } = await club(names, [["ALEX PIKE", 1000], ["PIKE", 3000]]);
    const data = await read();
    const question = data.batch.question!;
    expect(question.options).toHaveLength(20);
    const html = renderBoard(data, createElement(Question, { options: question.options }));
    expect(html.match(/class="match-card"/g)).toHaveLength(2);
    expect(html).toContain("See 20 possible matches");
    expect(html).toContain("Someone else");
    expect(html).toContain("Ask the payer");
  });

  it("puts the summary before Confirm for a preselected match with details collapsed", async () => {
    const { read } = await club(["Ari Bell"], [["BELL", 1000]]);
    const data = await read();
    const transfer = data.transfers[0];
    const html = renderBoard(data, createElement(MatchChooser, { transfer, options: transfer.mark!.options, onConfirm: vi.fn() }));
    expect(html).toContain("If you confirm");
    expect(html).toContain("Apply this 10.00 payment to Ari Bell.");
    expect(html.indexOf("Apply this 10.00")).toBeLessThan(html.indexOf("Confirm match for Ari Bell"));
    expect(html).not.toContain("What would change?");
  });

  it.each([2, 3])("shows exactly the changes saved for the household of %i", async (size) => {
    const { t, args, read, data, question, transfer } = await demo();
    const choice = question.options.find((o) => o.memberIds.length === size)!;
    expect(matchReason(transfer.mark?.evidence, question.options, question.exact, transfer.amount)).toContain("105.00");
    const preview = matchImpact(data, transfer, choice);
    expect(preview?.changes).toHaveLength(3);
    const summary = renderBoard(data, createElement(MatchSummary, { transfer, choice }));
    const pending = { ...data, batch: { ...data.batch, complete: false } };
    expect(renderBoard(pending, createElement(MatchSummary, { transfer, choice }))).not.toContain("would have no matching payment");
    expect(summary).toContain("Apply this 105.00 payment to");
    expect(summary).toContain(size === 3 ? "Diego Garcia would have no matching payment." : "Sofia Garcia and Mateo Garcia would have no matching payment.");
    expect(summary).toContain("No messages will be sent.");
    expect((await read()).answers).toHaveLength(0);

    await t.mutation(api.answers.give, { ...args, kind: "confirm", transferId: transfer._id, memberIds: choice.memberIds });
    const saved = await read();
    const receipt = renderBoard(saved, createElement(LatestAnswer));
    expect(receipt).toContain("4 transfers placed");
    expect(receipt).toContain("Who changed · 3 members");
    expect(receipt).toContain(size === 3 ? "70.00 due" : "35.00 due");
    expect(receipt).toContain(size === 3 ? "Maya Novak" : "Leo Novak");
    const fresh = await read();
    expect(renderBoard(fresh, createElement(LatestAnswer))).toEqual(receipt);
    expect(receipt).toContain("Payments needing an answer");
    expect(receipt).toContain(size === 3 ? "Why this reminder?" : "Why these reminders?");
    expect(receipt).toContain(size === 3
      ? "no transfer covered dues for Diego Garcia"
      : "no transfer covered dues for Sofia Garcia and Mateo Garcia");
    const links = size === 3
      ? ["Maya Garcia was already covered by GARCIA", "Maya Novak was already covered by MAYA", "Leo Novak was already covered by NOVAK"]
      : ["Leo Garcia was already covered by GARCIA", "Leo Novak was already covered by LEO", "Maya Novak was already covered by NOVAK"];
    for (const link of links) expect(receipt).toContain(link);
    const proof = fresh.answers[0].explanation!;
    const refs = proof.steps.map((step) => fresh.transfers.find((row) => row._id === step.transferId)?.reference);
    expect(refs).toEqual(size === 3 ? ["GARCIA", "MAYA", "NOVAK", "LEO"] : ["GARCIA", "LEO", "NOVAK", "MAYA"]);
    expect(proof).toMatchObject({ before: 4, after: 0, placed: 4, changed: 3 });
    expect(activity(fresh)).toContain("Replay decision · Version 2");
    expect(activity(fresh)).not.toContain("Draft reminder");
    const before = new Map(data.members.map((m) => [m._id, m.mark?.label]));
    expect(preview?.changes).toEqual(saved.members
      .filter((m) => before.get(m._id) !== m.mark?.label)
      .map((m) => ({ id: m._id, name: m.name, status: m.mark?.label })));
    await t.mutation(api.answers.undo, { demoToken: args.demoToken, answerId: saved.answers[0]._id });
    const undone = await read();
    expect(undone.members.map((m) => m.mark?.label)).toEqual(data.members.map((m) => m.mark?.label));
    expect(undone.answers[0].explanation).toEqual(proof);
    expect(renderBoard(undone, createElement(LatestAnswer))).toBe("");
    const history = activity(undone);
    expect(history).toContain("Historical result");
    expect(history).toContain(links[2]);
    expect(history).not.toContain("Draft reminder");
  });

  it("follows the actual forced matches in a private batch and keeps the replay private", async () => {
    const { t, batchId, read, confirm } = await club(
      ["Mila Stone", "Noah Stone", "Mila Grove", "Asha Grove"],
      [["STONE", 1000], ["GROVE", 1000], ["MILA", 1000]],
    );
    await confirm(0, 0);
    const board = await read();
    const html = renderBoard(board, createElement(LatestAnswer));
    expect(html).toContain("Mila Stone was already covered by STONE");
    expect(html).toContain("Mila Grove was already covered by MILA");
    expect(html).toContain("Draft reminder for Noah Stone");
    expect(await t.withIdentity({ subject: "other" }).query(api.batches.board, { batchId })).toBeNull();
    expect(JSON.stringify(board.answers[0].explanation)).not.toMatch(/GROVE|STONE|Mila/i);
  });

  it("keeps the old recipients in history when a family payment is corrected", async () => {
    const names = ["Alex", "Brooke", "Cole", "Dee", "Emil", "Fay", "Gray"].map((first) => first + " Pike");
    const { read, confirm } = await club(names, [["PIKE", 1000], ["PIKE", 3000]]);
    await confirm(0, 0);
    expect(renderBoard(await read(), createElement(LatestAnswer))).not.toContain("Draft reminder");
    await confirm(1, 1, 2, 3);
    const once = await read();
    const prior = once.answers.find((a) => a.atVersion === once.batch.version)!;
    const initial = renderBoard(once, createElement(LatestAnswer));
    for (const name of names.slice(4)) expect(initial).toContain(`Draft reminder for ${name}`);
    await confirm(1, 4, 5, 6);
    const corrected = await read();
    const replay = corrected.answers.find((a) => a._id === prior._id)!;
    expect(replay.undoneAt).toBeDefined();
    expect(replay.explanation).toEqual(prior.explanation);
    expect(activity(corrected)).not.toContain("Draft reminder");
    const current = renderBoard(corrected, createElement(LatestAnswer));
    for (const name of names.slice(1, 4)) expect(current).toContain(`Draft reminder for ${name}`);
    for (const name of names.slice(4)) expect(current).not.toContain(`Draft reminder for ${name}`);
  });

  it("keeps full counts with a bounded sample of a large decision", async () => {
    const { read, confirm } = await club(Array.from({ length: 90 }, (_, i) => "Person" + i + " Pike"), [["PIKE", 1000]]);
    await confirm(0, 0);
    const board = await read();
    const proof = board.answers[0].explanation!;
    expect(proof.changed).toBe(90);
    expect(proof.changes.length).toBeLessThanOrEqual(12);
    expect(getConvexSize(proof)).toBeLessThanOrEqual(1536);
    expect(activity(board)).toContain(`Showing ${proof.changes.length} of 90 changes`);
  });

  it("keeps a later payment from reopening an outdated reminder", async () => {
    const { owner, batchId, read, confirm } = await club(["Bina Lane", "Sol Lane"], [["LANE", 1000]]);
    await confirm(0, 0);
    const before = await read();
    const decision = before.answers[0];
    expect(renderBoard(before, createElement(LatestAnswer))).toContain("Draft reminder for Sol Lane");
    await owner.mutation(api.batches.addPayment, {
      batchId, version: before.batch.version, date: "2026-11-22", sender: "", reference: "Sol Lane",
      memberIds: [before.members[1]._id], amount: 1000,
    });
    const later = await read();
    expect(later.answers.find((a) => a._id === decision._id)?.explanation).toEqual(decision.explanation);
    const current = renderBoard(later, createElement(LatestAnswer));
    expect(current).toContain("Paid");
    expect(current).not.toContain("Draft reminder");
    expect(current).not.toContain("10.00 due");
    const past = activity(later);
    expect(past).toContain("Historical result");
    expect(past).toContain("10.00 due");
    expect(past).not.toContain("Draft reminder");
  });

  it("withholds a balance when an unmatched short transfer names the same member", async () => {
    const { read, confirm } = await club(
      ["Rex Mills", "Dana Mills"], [["MILLS", 1000], ["Dana Mills", 200]],
    );
    await confirm(0, 0);
    const board = await read();
    const dana = board.answers[0].explanation?.changes.find((c) => c.memberId === board.members[1]._id);
    expect(dana).toMatchObject({ to: "unpaid" });
    expect(dana?.balance).toBeUndefined();
    const result = renderBoard(board, createElement(LatestAnswer));
    expect(result).toContain("Needs review");
    expect(result).not.toContain("Draft reminder");
  });

  it("uses the sum of confirmed instalments for the saved balance and reminder", async () => {
    const { read, confirm, owner, batchId } = await club(["Ari Bell"], [["BELL", 200], ["BELL", 400]]);
    await confirm(0, 0);
    await confirm(1, 0);
    const partial = await read();
    const result = renderBoard(partial, createElement(LatestAnswer));
    expect(result).toContain("Draft reminder for Ari Bell");
    expect(result).toContain("4.00 due");
    const transferId = await owner.mutation(api.batches.addPayment, {
      batchId, version: partial.batch.version, amount: 400, reference: "CASH", date: "2026-11-06", sender: "", memberIds: [],
    });
    const pending = await read();
    expect(reportSnapshot(pending).balances.size).toBe(0);
    expect(renderBoard(pending, createElement(LatestAnswer))).not.toContain("Draft reminder");
    await owner.mutation(api.answers.give, {
      batchId, transferId, kind: "confirm", memberIds: [partial.members[0]._id],
    });
    const full = await read();
    expect(renderBoard(full, createElement(LatestAnswer))).not.toContain("Draft reminder");
    expect(activity(full)).toContain("4.00 due");
  });

  it.each(["confirm", "notDues"] as const)("keeps the %s note in Activity after undo and out of report rows", async (kind) => {
    vi.stubEnv("DEMO_SHEET_ID", undefined);
    const { t, args, read, question, transfer } = await demo();
    const note = "Private receipt check by phone";
    const memberIds = kind === "confirm" ? question.options[0].memberIds : [];
    await t.mutation(api.answers.give, { ...args, kind, transferId: transfer._id, memberIds, note: `  ${note}  ` });
    const saved = await read();
    const answer = saved.answers[0];
    expect(answer.note).toBe(note);
    expect(activity(saved)).toContain(note);

    const reportId = await t.mutation(api.reports.create, args);
    const report = await t.query(api.reports.get, { reportId, demoToken: args.demoToken });
    expect(report?.rows).toHaveLength(saved.members.length);
    expect(JSON.stringify(report?.rows)).not.toContain(note);

    await t.mutation(api.answers.undo, { demoToken: args.demoToken, answerId: answer._id });
    const undone = await read();
    expect(undone.answers[0]).toMatchObject({ _id: answer._id, undoneAt: expect.any(Number), note });
    const history = activity(undone);
    expect(history).toContain("Undone");
    expect(history).toContain(note);
  });

  it("limits a long confirmation note and omits a blank replacement", async () => {
    const { t, args, read, question, transfer } = await demo();
    const match = { ...args, kind: "confirm" as const, transferId: transfer._id, memberIds: question.options[0].memberIds };
    await t.mutation(api.answers.give, { ...match, note: "x".repeat(281) });
    expect((await read()).answers[0].note).toBe("x".repeat(280));
    await t.mutation(api.answers.give, { ...match, note: "  " });
    const { answers } = await read();
    const current = answers.find((a) => a.undoneAt === undefined);
    expect(current).toBeDefined();
    expect(current).not.toHaveProperty("note");
  });

  it("avoids presenting a sample ledger as a guaranteed outcome", async () => {
    const { data, question, transfer } = await demo();
    const choice = question.options[0];
    data.batch.ledgers = 3;
    expect(matchImpact(data, transfer, choice)).toEqual({ settles: choice.settles });
    expect(renderBoard(data, createElement(MatchSummary, { transfer, choice }))).not.toContain("would have no matching payment");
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
