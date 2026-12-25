export type PeriodView = "review" | "members" | "transfers" | "report" | "activity" | "ledgers";
export type PeriodForm = "payment" | "members" | "bank";
export type PeriodTarget = { view: PeriodView; form?: PeriodForm };

// Explicit paths also serve as the allowlist for sign-in return destinations.
const destinations = new Map<string, PeriodTarget>([
  ["", { view: "review" }],
  ["members", { view: "members" }],
  ["payments", { view: "transfers" }],
  ["report", { view: "report" }],
  ["activity", { view: "activity" }],
  ["compare", { view: "ledgers" }],
  ["payment", { view: "review", form: "payment" }],
  ["bank", { view: "review", form: "bank" }],
  ["members/new", { view: "members", form: "members" }],
]);

export function periodRoute(path: string) {
  const match = /^\/b\/([a-z0-9]+)(?:\/(.+))?$/.exec(path);
  if (!match) return;
  const target = destinations.get(match[2] ?? "");
  return target && { id: match[1], ...target };
}

export function periodPath(id: string, view: PeriodView) {
  for (const [part, target] of destinations) {
    if (!target.form && target.view === view) return `/b/${id}${part && "/" + part}`;
  }
  throw new Error("Unknown period view");
}
