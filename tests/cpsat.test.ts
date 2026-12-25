/**
 * Runs the real CP-SAT script (the one convex/daytona.ts sends to the sandbox)
 * on this machine and checks that it agrees with the TypeScript engine on
 * every fact. Needs a Python with OR-Tools: set ORTOOLS_PYTHON to its path.
 * Without one the suite is skipped, not passed.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { disagreements, solve, solverJobs, type SolveInput, type SolverJob, type SolverSaid } from "../convex/matching";
import { demoMembers, demoTransfers } from "../shared/demoBatch";
import { nearBatch, randomBatch } from "./random";

const python = process.env.ORTOOLS_PYTHON ?? "python3";
const hasOrTools = (() => {
  try { execFileSync(python, ["-c", "import ortools"], { stdio: "ignore" }); return true; } catch { return false; }
})();

const source = readFileSync(new URL("../convex/daytona.ts", import.meta.url), "utf8");
const script = source.slice(source.indexOf("String.raw`") + "String.raw`".length, source.lastIndexOf("`;"));
const dir = mkdtempSync(join(tmpdir(), "dues-cpsat-"));
writeFileSync(join(dir, "cpsat.py"), script);

function cpsat(jobs: SolverJob[]): { groups: SolverSaid[]; checks: number } {
  const file = join(dir, `problem-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(file, JSON.stringify({ groups: jobs }));
  const out = execFileSync(python, [join(dir, "cpsat.py"), file], { encoding: "utf8", maxBuffer: 64e6 });
  return JSON.parse(out.trim().split("\n").pop()!);
}

/** Members whose status differs between the engine's two ledgers, per group. */
function engineSpread(input: SolveInput) {
  const sol = solve(input);
  const packed = solverJobs(sol);
  const status = new Map(sol.members.map((m) => [m.memberId, m]));
  return packed.map((p) => ({
    ...p,
    spread: p.ids.filter((id) => status.get(id)!.ledgerA !== status.get(id)!.ledgerB).length,
  }));
}

describe.skipIf(!hasOrTools)("CP-SAT agrees with the engine", () => {
  const demo = (patch: Partial<SolveInput>): SolveInput => ({
    members: demoMembers, transfers: demoTransfers, assumptions: { everyTransferIsDues: true, paidInFull: true }, ...patch,
  });

  it("on the demo batch, under each pair of assumptions", () => {
    for (const everyTransferIsDues of [true, false]) for (const paidInFull of [true, false]) {
      const packed = engineSpread(demo({ assumptions: { everyTransferIsDues, paidInFull } }));
      const said = cpsat(packed.map((p) => p.job));
      expect(disagreements(packed.map((p) => p.job), said.groups)).toEqual([]);
      // Ledger B is as far from Ledger A as any valid ledger can be.
      packed.forEach((p, i) => { if (p.group.ledgers !== null && !p.group.conflict) expect(p.spread).toBe(said.groups[i].differ); });
    }
  });

  it("on 400 random batches, when the engine lists every ledger", () => {
    const packed = Array.from({ length: 400 }, (_, seed) => engineSpread(randomBatch(seed + 1))).flat();
    expect(packed.length).toBeGreaterThan(150);
    const said = cpsat(packed.map((p) => p.job));
    expect(disagreements(packed.map((p) => p.job), said.groups)).toEqual([]);
    packed.forEach((p, i) => { if (p.group.ledgers !== null && !p.group.conflict) expect(p.spread).toBe(said.groups[i].differ); });
  }, 120_000);

  it("on 400 random batches, when the engine may only prove facts one at a time", () => {
    const packed = Array.from({ length: 400 }, (_, seed) => solverJobs(solve({ ...randomBatch(seed + 1), enumerationCap: 0 }))).flat();
    const said = cpsat(packed.map((p) => p.job));
    expect(disagreements(packed.map((p) => p.job), said.groups)).toEqual([]);
  }, 120_000);

  it("on 400 random batches where amounts may differ from the dues by an allowed amount", () => {
    const packed = Array.from({ length: 400 }, (_, seed) => engineSpread(nearBatch(seed + 1))).flat();
    expect(packed.length).toBeGreaterThan(150);
    const said = cpsat(packed.map((p) => p.job));
    expect(disagreements(packed.map((p) => p.job), said.groups)).toEqual([]);
    packed.forEach((p, i) => { if (p.group.ledgers !== null && !p.group.conflict) expect(p.spread).toBe(said.groups[i].differ); });
  }, 120_000);

  it("flags a wrong label, so agreement means something", () => {
    const packed = engineSpread(demo({}));
    const jobs = packed.map((p) => structuredClone(p.job));
    const target = jobs.find((j) => j.transfers.some((t) => t.expect.includes(true)))!;
    const row = target.transfers.find((t) => t.expect.includes(true))!;
    row.expect[row.expect.indexOf(true)] = false; // claim a possible match is impossible
    expect(disagreements(jobs, cpsat(jobs).groups).length).toBeGreaterThan(0);
  });
});
