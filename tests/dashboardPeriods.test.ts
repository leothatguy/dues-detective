import { afterEach, describe, expect, it, vi } from "vitest";
import { periodChoices, rememberPeriod, restoredPeriod, selectedPeriod } from "../src/lib/dashboardPeriods";

const periods = ["new", "old", "older"].map((_id) => ({
  _id, name: "Oak club", period: "This period", _creationTime: 1799740800000,
}));

describe("choosing a dues period", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("distinguishes older periods created with the same name even in the same minute", () => {
    const choices = periodChoices(periods);
    expect(new Set(choices.map((c) => c.option)).size).toBe(3);
    expect(choices[0].option).toContain("#3");
    expect(choices.at(-1)?.option).toContain("#1");
    expect(periodChoices([periods[1]])[0].option).toBe("This period");
  });

  it("restores an earlier choice after recording a late payment", () => {
    expect(restoredPeriod(periods, "new:older")).toBe(periods[2]);
  });

  it("defaults to the latest when a new period was created, or the saved one was deleted", () => {
    for (const stored of ["old:older", "new:deleted", null, "unknown"]) {
      expect(restoredPeriod(periods, stored)).toBe(periods[0]);
    }
  });

  it("keeps a selected period per group and stores only IDs", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      setItem: (key: string, value: string) => storage.set(key, value),
      getItem: (key: string) => storage.get(key) ?? null,
    });
    rememberPeriod("one", "new", "old");
    expect([...storage.values()]).toEqual(["new:old"]);
    expect(selectedPeriod("one", periods)).toBe(periods[1]);
    expect(selectedPeriod("two", periods)).toBe(periods[0]);
  });

  it("still opens the latest when browser storage is unavailable", () => {
    vi.stubGlobal("sessionStorage", undefined);
    expect(() => rememberPeriod("org", "new", "old")).not.toThrow();
    expect(selectedPeriod("org", periods)).toBe(periods[0]);
  });
});
