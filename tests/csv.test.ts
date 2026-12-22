import { describe, expect, it } from "vitest";
import { guess, monthFirst, toIsoDate, toMinor } from "../src/lib/csv";

describe("reading amounts", () => {
  it("reads common ways of writing money", () => {
    expect(toMinor("70")).toBe(7000);
    expect(toMinor("70.00")).toBe(7000);
    expect(toMinor("70.5")).toBe(7050);
    expect(toMinor("£1,250.00")).toBe(125000);
    expect(toMinor("1.250,00")).toBe(125000);
    expect(toMinor("1,250")).toBe(125000);
    expect(toMinor("NGN 12,500.00")).toBe(1250000);
    expect(toMinor(" 35,00 € ")).toBe(3500);
  });
  it("treats money going out, blanks and words as no payment", () => {
    expect(toMinor("-70.00")).toBe(0);
    expect(toMinor("")).toBe(0);
    expect(toMinor(undefined)).toBe(0);
    expect(toMinor("n/a")).toBe(0);
    expect(toMinor("0.00")).toBe(0);
  });
});

describe("reading dates", () => {
  it("keeps ISO dates and reads day-first dates", () => {
    expect(toIsoDate("2026-11-03")).toBe("2026-11-03");
    expect(toIsoDate("2026-11-03T09:15:00Z")).toBe("2026-11-03");
    expect(toIsoDate("03/11/2026")).toBe("2026-11-03");
    expect(toIsoDate("3-11-26")).toBe("2026-11-03");
    expect(toIsoDate("3.11.2026")).toBe("2026-11-03");
  });
  it("reads month-first dates when the column shows that is the style", () => {
    const column = ["11/03/2026", "11/17/2026", "12/01/2026"];
    expect(monthFirst(column)).toBe(true);
    expect(toIsoDate("11/03/2026", monthFirst(column))).toBe("2026-11-03");
    expect(monthFirst(["03/11/2026", "17/11/2026"])).toBe(false);
    expect(monthFirst(["03/11/2026", "04/11/2026"])).toBe(false); // cannot tell: stay day first
    expect(monthFirst(["13/11/2026", "11/13/2026"])).toBe(false); // mixed: stay day first
  });
});

describe("guessing columns", () => {
  it("prefers an exact heading, then a heading that contains the word", () => {
    expect(guess(["Date", "Narrative", "Credit", "Debit"], ["credit", "amount"])).toBe("Credit");
    expect(guess(["Transaction Date", "Details", "Paid In"], ["date"])).toBe("Transaction Date");
    expect(guess(["Member Name", "Amount Due"], ["due", "amount"])).toBe("Amount Due");
    expect(guess(["A", "B"], ["date"])).toBe("");
  });
});
