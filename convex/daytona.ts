"use node";
/**
 * The exact second opinion: Google OR-Tools CP-SAT, run in a Daytona sandbox.
 *
 * The TypeScript engine labels a batch inside a Convex transaction, where time
 * is short. This action gives the same groups to a real constraint solver with
 * room to work, and does two jobs the quick check cannot promise on its own:
 *   1. It proves every "certain" label a second, independent way. If the two
 *      ever disagree, the run is marked "disagreed" and reported to Sentry.
 *   2. It finds the valid ledger that differs MOST from Ledger A (an
 *      optimisation, not a search), for groups too large to list.
 * Each run gets a fresh, isolated sandbox that is deleted afterwards, so one
 * group's member data never meets another's.
 */
import { Daytona } from "@daytona/sdk";
import { ImageV0 } from "@daytona/sdk/v0";
import { v, type Infer } from "convex/values";
import { env, internalAction } from "./_generated/server";
import { disagreements, type SolverJob } from "./matching";
import { flag, watched } from "./monitoring";
import { vGroup, vVerdict } from "./schema";

// Python 3.12 with OR-Tools. Daytona builds this image on first use and keeps the build.
const image = () => ImageV0.debianSlim("3.12").pipInstall(["ortools==9.15.6755"]).workdir("/work");

type Verdict = Infer<typeof vVerdict>;

export const crossCheck = internalAction({
  args: { groups: v.array(vGroup) },
  returns: vVerdict,
  handler: async (_ctx, { groups }): Promise<Verdict> =>
    watched("daytona.crossCheck", { groups: groups.length }, async () => {
      const started = Date.now();
      // Keys made in the Daytona dashboard belong to the API the SDK calls `v0`.
      const daytona = new Daytona({ apiKey: env.DAYTONA_API_KEY }).v0;
      // Ephemeral: if this action dies before the delete below, Daytona removes the sandbox itself.
      const sandbox = await daytona.create(
        { image: image(), ephemeral: true, autoStopInterval: 5, labels: { app: "dues-detective" } },
        { timeout: 480 },
      );
      try {
        const files = [
          { source: Buffer.from(CPSAT), destination: "/work/cpsat.py" },
          { source: Buffer.from(JSON.stringify({ groups })), destination: "/work/problem.json" },
        ];
        // A sandbox that has only just started can refuse its first request, so try twice.
        await sandbox.fs.uploadFiles(files, 30).catch(() => sandbox.fs.uploadFiles(files, 30));
        const run = await sandbox.process.executeCommand("python cpsat.py problem.json", "/work", undefined, 120);
        if (run.exitCode !== 0) throw new Error(`CP-SAT exited ${run.exitCode}: ${run.result.slice(-400)}`);
        const answer = run.result.trim().split("\n").reverse().find((line) => line.startsWith("{")) ?? "{}";
        const out = JSON.parse(answer) as Pick<Verdict, "checks" | "groups">;

        // Compare the solver's facts with what the TypeScript engine claimed.
        const differ = disagreements(groups as SolverJob[], out.groups);
        if (differ.length) await flag("Engine and CP-SAT disagree", { count: differ.length, detail: differ.slice(0, 5).join(" ") });
        return { ms: Date.now() - started, checks: out.checks, groups: out.groups, disagreements: differ };
      } finally {
        await daytona.delete(sandbox).catch(() => undefined);
      }
    }),
});

/**
 * The model. One boolean per (transfer, option). Each transfer takes exactly
 * one option; each member is covered at most once. Facts are proved with
 * assumptions, and every solution found is reused as a witness for other facts.
 */
const CPSAT = String.raw`
import json, sys
from ortools.sat.python import cp_model

PAID, PART, UNPAID = 1, 2, 4
NAMES = {PAID: "paid", PART: "partPaid", UNPAID: "unpaid"}
checks = 0

def solve_group(g):
    global checks
    T, n = g["transfers"], len(g["members"])
    model = cp_model.CpModel()
    x = [[model.NewBoolVar(f"x{t}_{o}") for o in range(len(tr["options"]))] for t, tr in enumerate(T)]
    full = [[] for _ in range(n)]
    part = [[] for _ in range(n)]
    for t, tr in enumerate(T):
        model.AddExactlyOne(x[t])
        for o, members in enumerate(tr["options"]):
            for k in members:
                (part if tr["part"][o] else full)[k].append(x[t][o])
    for k in range(n):
        if full[k] or part[k]:
            model.AddAtMostOne(full[k] + part[k])

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 20
    solver.parameters.num_workers = 4
    possible = [[None] * len(tr["options"]) for tr in T]
    mask = [0] * n

    def status(k):
        if any(solver.Value(v) for v in full[k]): return PAID
        if any(solver.Value(v) for v in part[k]): return PART
        return UNPAID

    def attempt(assume):
        global checks
        checks += 1
        model.ClearAssumptions()
        if assume: model.AddAssumptions(assume)
        result = solver.Solve(model)
        if result in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            for t in range(len(T)):
                for o in range(len(x[t])):
                    if solver.Value(x[t][o]): possible[t][o] = True
            for k in range(n): mask[k] |= status(k)
            return True
        if result == cp_model.INFEASIBLE: return False
        sys.exit("CP-SAT ran out of time on a group; no label was taken from it.")  # never read a timeout as a fact

    if not attempt([]):
        return {"conflict": True, "possible": [[False] * len(r) for r in possible], "labels": ["conflict"] * n, "b": [-1] * len(T), "differ": 0}
    for t in range(len(T)):
        for o in range(len(x[t])):
            if possible[t][o] is None:
                possible[t][o] = attempt([x[t][o]])
    for k in range(n):
        if not mask[k] & UNPAID and (full[k] or part[k]):
            attempt([v.Not() for v in full[k] + part[k]])

    # The valid ledger that differs most from Ledger A.
    a_status = [UNPAID] * n
    for t, tr in enumerate(T):
        if tr["a"] >= 0:
            for k in tr["options"][tr["a"]]:
                a_status[k] = PART if tr["part"][tr["a"]] else PAID
    model.ClearAssumptions()
    differ = []
    for k in range(n):
        if a_status[k] == UNPAID: differ.append(sum(full[k] + part[k]))
        elif a_status[k] == PAID: differ.append(1 - sum(full[k]))
        else: differ.append(1 - sum(part[k]))
    model.Maximize(sum(differ))
    checks += 1
    result = solver.Solve(model)
    b = [next((o for o in range(len(x[t])) if solver.Value(x[t][o])), -1) for t in range(len(T))] if result in (cp_model.OPTIMAL, cp_model.FEASIBLE) else [tr["a"] for tr in T]
    far = int(round(solver.ObjectiveValue())) if result in (cp_model.OPTIMAL, cp_model.FEASIBLE) else 0
    labels = [NAMES.get(m, "depends") if m else "unpaid" for m in mask]
    return {"conflict": False, "possible": [[bool(p) for p in row] for row in possible], "labels": labels, "b": b, "differ": far}

problem = json.load(open(sys.argv[1]))
print(json.dumps({"groups": [solve_group(g) for g in problem["groups"]], "checks": checks}))
`;
