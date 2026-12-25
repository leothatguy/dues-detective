import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { reportSnapshot } from "../shared/collections";
import { LatestAnswer } from "../src/components/board/Question";
import { CompactCheck } from "../src/components/board/Side";
import { Report } from "../src/components/board/Report";
import { Board, type BoardData } from "../src/components/board/context";

const modules = import.meta.glob("../convex/**/*.ts");
vi.mock("convex/react", () => ({ useMutation: () => vi.fn(), useConvex: () => ({}) }));

function preview(data: BoardData, view: ReactNode = createElement(Report)) {
  const value = {
    data, statement: reportSnapshot(data), busy: false, token: undefined,
    member: new Map(data.members.map((m) => [m._id, m])),
    transfer: new Map(data.transfers.map((t) => [t._id, t])),
    answer: vi.fn(), undo: vi.fn(), withWrite: vi.fn(),
  };
  return renderToStaticMarkup(createElement(Board.Provider, { value }, view));
}

async function demo() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  workflow.register(t);
  const demoToken = "report-safety-test";
  const batchId = await t.mutation(api.batches.startDemo, { demoToken });
  const args = { batchId, demoToken };
  const read = async () => (await t.query(api.batches.board, args))!;
  const save = async () => {
    const reportId = await t.mutation(api.reports.create, args);
    return (await t.query(api.reports.get, { reportId, demoToken }))!;
  };
  return { t, args, read, save };
}

describe("report safety", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("DAYTONA_API_KEY", undefined);
    vi.stubEnv("COMPOSIO_API_KEY", undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("keeps named short transfers under review until the batch allows partial payments", async () => {
    const { t, args, read, save } = await demo();
    const before = await read();
    expect(before.members.find((m) => m.name === "Priya Patel")?.mark).toMatchObject({ label: "unpaid", checked: true });
    const html = preview(before);
    expect(html).toContain("4 members would be listed as undecided");
    expect(html).toContain("Review unmatched transfers for Priya Patel");
    const report = await save();
    expect(report.rows.find((m) => m.name === "Priya Patel")).toMatchObject({
      status: "Undecided", reason: expect.stringContaining("Needs review"),
    });
    expect(report.totals).toMatchObject({ unpaid: 6, undecided: 4, partPaid: 0 });
    await t.mutation(api.batches.setAssumptions, {
      ...args, assumptions: { everyTransferIsDues: true, paidInFull: false },
    });
    const updated = preview(await read());
    expect(updated).not.toContain("Review unmatched transfers for Priya Patel");
    const next = await save();
    expect(next.rows.find((m) => m.name === "Priya Patel")?.status).toBe("Part paid");
    expect(updated).toContain(`${next.totals.undecided} members would be listed as undecided`);
    expect(next.totals.partPaid).toBeGreaterThanOrEqual(1);
    expect(await t.query(api.reports.get, { reportId: report._id, demoToken: args.demoToken })).toEqual(report);
  });

  it("keeps the short transfer separate after the Garcia answer settles the linked transfers", async () => {
    const { t, args, read, save } = await demo();
    const question = (await read()).batch.question!;
    const family = question.options.find((o) => o.memberIds.length === 3)!;
    await t.mutation(api.answers.give, {
      ...args, transferId: question.transferId, kind: "confirm", memberIds: family.memberIds,
    });
    const resolved = await read();
    expect(resolved.transfers.some((row) => row.mark?.label === "needsQuestion")).toBe(false);
    expect(preview(resolved)).toContain("1 member would be listed as undecided");
    const report = await save();
    expect(report.rows.filter((r) => r.status === "Undecided").map((r) => r.name)).toEqual(["Priya Patel"]);
    expect(report.rows.find((r) => r.name === "Diego Garcia")?.status).toBe("Not paid");
  });

  it.each([
    { size: 3, people: ["Diego Garcia"], balance: "70.00" },
    { size: 2, people: ["Sofia Garcia", "Mateo Garcia"], balance: "35.00" },
  ])("offers only the new balances after choosing the family of $size", async ({ size, people, balance }) => {
    const { t, args, read } = await demo();
    const previous = await read();
    const question = previous.batch.question!;
    const family = question.options.find((o) => o.memberIds.length === size)!;
    await t.mutation(api.answers.give, {
      ...args, transferId: question.transferId, kind: "confirm", memberIds: family.memberIds,
    });
    const resolved = await read();
    const answer = createElement(LatestAnswer);
    const html = preview(resolved, answer);
    expect(html).toContain("4 transfers placed");
    expect(html.match(/aria-label="Draft reminder for /g)).toHaveLength(people.length);
    for (const name of people) expect(html).toContain(`Draft reminder for ${name}`);
    expect(html.split(`>${balance}</span> outstanding`)).toHaveLength(people.length + 1);
    expect(preview(await read(), answer)).toEqual(html);
    const old = { ...resolved, answers: resolved.answers.map((row) => ({ ...row, explanation: undefined })) };
    expect(preview(old, answer)).not.toContain("Draft reminder");
    const stale = { ...resolved, batch: { ...resolved.batch, version: resolved.batch.version + 1 } };
    expect(preview(stale, answer)).not.toContain("Draft reminder");
    expect(preview({ ...resolved, batch: { ...resolved.batch, complete: false } }, answer)).not.toContain("Draft reminder");
    await t.run((ctx) => ctx.db.insert("solverRuns", {
      batchId: args.batchId, batchVersion: resolved.batch.version, status: "disagreed",
    }));
    expect(preview(await read(), answer)).not.toContain("Draft reminder");
  });

  it("shows the independent check on small screens only for a matching, solved version", async () => {
    const { t, args, read } = await demo();
    const { batch } = await read();
    await t.run((ctx) => ctx.db.insert("solverRuns", {
      batchId: args.batchId, batchVersion: batch.version, status: "agreed", checks: 34,
    }));
    const checked = await read();
    const compact = createElement(CompactCheck);
    expect(preview(checked, compact)).toContain("Solvers agree · 34 checks");
    const version = batch.version + 1;
    expect(preview({ ...checked, batch: { ...batch, version } }, compact)).toBe("");
    expect(preview({ ...checked, batch: { ...batch, version, solvedVersion: version } }, compact)).toBe("");
  });

  it("blocks current disagreements in the preview and the mutation while keeping prior reports readable", async () => {
    const { t, args, read, save } = await demo();
    const saved = await save();
    await t.run((ctx) => ctx.db.insert("solverRuns", {
      batchId: args.batchId, batchVersion: saved.batchVersion, status: "disagreed",
    }));
    const html = preview(await read());
    expect(html).toContain("The two checks disagree.");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Write report<\/button>/);
    expect(html).toContain(saved.number);
    await expect(t.mutation(api.reports.create, args)).rejects.toThrow(/two checks disagree/);
    expect((await read()).reports).toHaveLength(1);
    expect(await t.query(api.reports.get, { reportId: saved._id, demoToken: args.demoToken })).toEqual(saved);
  });

  it("ignores a disagreement from an older batch version", async () => {
    const { t, args, read, save } = await demo();
    const { batch } = await read();
    await t.run((ctx) => ctx.db.insert("solverRuns", {
      batchId: args.batchId, batchVersion: batch.version - 1, status: "disagreed",
    }));
    const html = preview(await read());
    expect(html).not.toContain("The two checks disagree.");
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Write report<\/button>/);
    expect((await save()).totals.collected).toBeGreaterThan(0);
  });
});
