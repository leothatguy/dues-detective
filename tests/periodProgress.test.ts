import { expect, it } from "vitest";
import { periodProgress } from "../src/lib/periodProgress";

const balanced = { collected: 24500, due: 24500, outstanding: 0, unresolved: 0, owing: 0, paid: 7, reviewing: 0 };

it("offers the next useful step for a new period, late payments, or a fully paid family", () => {
  expect(periodProgress({ ...balanced, paid: 0, collected: 0, owing: 7, outstanding: 24500 }, 0, false).action).toBe("members");
  const progress = periodProgress({ ...balanced, paid: 4, collected: 14000, owing: 3, outstanding: 10500 }, 2, false);
  expect(progress.title).toContain("105.00");
  expect(progress.action).toBe("owing");
  expect(periodProgress(balanced, 3, false).action).toBe("report");
});

it("avoids suggesting reminders or declaring completion when a check is incomplete", () => {
  expect(periodProgress(balanced, 2, true).action).toBe("payments");
  expect(periodProgress({ ...balanced, paid: 6, reviewing: 1, unresolved: 3500 }, 2, false).action).toBe("payments");
});
