/**
 * A measurement as well as a check. Each made-up club comes with the truth:
 * who every transfer really paid for (`clubWithTruth` in ./random). Two ways
 * of doing the books are run on the same transfers.
 *
 *  - A first-match rule: take the transfers in date order and give each one
 *    to the first option the engine itself lists whose members are still
 *    unpaid. It never asks anybody.
 *  - Dues Detective, with a treasurer who answers every question truthfully,
 *    under the search budget the live backend uses.
 *
 * The test fails if the engine ever writes a name that the truth contradicts,
 * before or after any answer, or if a club is left with a question it cannot
 * ask. The README quotes the run on 1,000 clubs, which prints its counts:
 *   CLUBS=1000 npx vitest run tests/measured.test.ts --silent=false
 * The default is smaller to keep the suite quick.
 */
import { describe, expect, it } from "vitest";
import { solve, type Answer, type Solution } from "../convex/matching";
import { clubWithTruth } from "./random";

const CLUBS = Number(process.env.CLUBS ?? 100);
const LIVE_BUDGET = 150_000; // the value convex/solve.ts passes
const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

describe("measured against the truth on made-up clubs", () => {
  it(`writes no wrong name on ${CLUBS} clubs where a first-match rule writes many`, () => {
    const n = {
      clubs: 0, members: 0, transfers: 0, checks: 0, wrong: 0, truthNotOffered: 0,
      placedAtOnce: 0, unclearAtStart: 0, questions: 0, budgetRanOut: 0, leftOpen: 0,
      firstMatchWrongTransfers: 0, paidButChased: 0, unpaidButCleared: 0, clubsWithWrongReminder: 0,
    };
    for (let seed = 1; seed <= CLUBS; seed++) {
      const { members, transfers, truth } = clubWithTruth(seed);
      if (!transfers.length) continue;
      const paid = new Set([...truth.values()].flat());
      const assumptions = { everyTransferIsDues: true, paidInFull: true };
      const answers: Answer[] = [];
      const run = () => solve({ members, transfers, assumptions, answers, nodeBudget: LIVE_BUDGET });
      const check = (s: Solution) => {
        for (const t of s.transfers) {
          const real = truth.get(t.transferId)!;
          if (!t.options.some((o) => same(o.memberIds, real))) n.truthNotOffered++;
          if (t.label !== "placed") continue;
          n.checks++;
          const kept = t.options.filter((o) => o.possible === true);
          if (kept.length !== 1 || !same(kept[0].memberIds, real)) n.wrong++;
        }
        for (const m of s.members) {
          if (m.label !== "paid" && m.label !== "unpaid") continue;
          n.checks++;
          if ((m.label === "paid") !== paid.has(m.memberId)) n.wrong++;
        }
      };

      let sol = run();
      check(sol);
      n.clubs++; n.members += members.length; n.transfers += transfers.length;
      n.placedAtOnce += sol.transfers.filter((t) => t.label === "placed").length;
      n.unclearAtStart += sol.transfers.filter((t) => t.label === "needsQuestion").length;
      if (!sol.stats.complete) n.budgetRanOut++;

      // The first-match rule, on the options and the order the engine itself produced.
      const cleared = new Set<string>();
      const byDate = [...sol.transfers].sort((a, b) =>
        transfers.find((t) => t.id === a.transferId)!.date.localeCompare(transfers.find((t) => t.id === b.transferId)!.date));
      for (const t of byDate) {
        const first = t.options.find((o) => o.memberIds.length > 0 && o.memberIds.every((id) => !cleared.has(id)));
        if (!first) continue;
        first.memberIds.forEach((id) => cleared.add(id));
        if (!same(first.memberIds, truth.get(t.transferId)!)) n.firstMatchWrongTransfers++;
      }
      const chased = [...paid].filter((id) => !cleared.has(id)).length;
      const excused = [...cleared].filter((id) => !paid.has(id)).length;
      n.paidButChased += chased; n.unpaidButCleared += excused;
      if (chased || excused) n.clubsWithWrongReminder++;

      // The treasurer answers whatever is asked, truthfully, until nothing is left to ask.
      const asked = new Set<string>();
      while (sol.question && !asked.has(sol.question.transferId)) {
        const id = sol.question.transferId;
        asked.add(id);
        answers.push({ kind: "confirm", transferId: id, memberIds: truth.get(id)! });
        sol = run();
        check(sol);
      }
      n.questions += asked.size;
      if (sol.question || sol.transfers.some((t) => t.label === "needsQuestion" || t.label === "conflict")) n.leftOpen++;
    }
    console.log("measured " + JSON.stringify(n));

    expect(n.clubs).toBeGreaterThan(0);
    expect(n.truthNotOffered).toBe(0); // the made-up truth is always a valid ledger
    expect(n.wrong).toBe(0);
    expect(n.leftOpen).toBe(0);
    expect(n.firstMatchWrongTransfers).toBeGreaterThan(0); // the comparison means something
  }, 900_000);
});
