import { describe, expect, it } from "vitest";
import { nextPeriod, pastedMembers, periodKey, typedMembers } from "../src/lib/periodSetup";

describe("setting up a dues period", () => {
  it("suggests a unique month even on a 31st and across a new year", () => {
    expect(nextPeriod([], new Date(2026, 11, 31))).toBe("December 2026");
    expect(nextPeriod([" DECEMBER   2026 ", "January 2027"], new Date(2026, 11, 31))).toBe("February 2027");
    expect(periodKey("  First  TERM ")).toBe(periodKey("First term"));
  });

  it("uses one due and household for seven names and supports other dues in the same list", () => {
    const { valid, error } = typedMembers([
      { names: " Ada  Okoro\nBen Okoro\r\nChidi Okoro\n\nDara Okoro\nEmeka Okoro\nFola Okoro\nGrace Okoro", dues: "35", household: " Okoro " },
      { names: "Sam Vale", dues: "65,00", household: "" },
    ]);
    expect(error).toBe("");
    expect(valid).toHaveLength(8);
    expect(valid[0]).toEqual({ name: "Ada Okoro", code: "M001", household: "Okoro", due: 3500 });
    expect(valid.slice(0, 7).reduce((sum, m) => sum + m.due, 0)).toBe(24500);
    expect(valid[7]).toEqual({ name: "Sam Vale", code: "M008", household: "", due: 6500 });
  });

  it("identifies mistakes in manual lists and avoids treating pasted columns as part of names", () => {
    const entry = { names: "Ada\n ada ", dues: "35.00", household: "Okoro" };
    expect(typedMembers([entry]).error).toContain("Line 2");
    expect(typedMembers([{ ...entry, names: "Ada\t35" }]).error).toContain("Paste rows");
    expect(typedMembers([{ ...entry, names: "Ada,35,Okoro" }]).error).toContain("Paste rows");
    expect(typedMembers([{ ...entry, names: "Ada", dues: "-4" }]).error).toContain("positive");
    expect(typedMembers([{ ...entry, names: "Ada" }, { ...entry, names: "  " }]).error).toContain("List 2");
    expect(typedMembers([{ ...entry, names: "Ada" }, { ...entry, names: "Ada", household: "Obi" }]).valid).toHaveLength(2);
  });

  it("reads Excel headings in any order, preserves member codes and avoids generated code collisions", () => {
    const pasted = "Member ID\tFamily\tMember name\tAmount due\r\n\tOkoro\tAda\t₦1,250.00\r\nM001\tVale\tSam\t70.50\r\n";
    expect(pastedMembers(pasted).valid).toEqual([
      { name: "Ada", household: "Okoro", code: "M002", due: 125000 },
      { name: "Sam", household: "Vale", code: "M001", due: 7050 },
    ]);
  });

  it("accepts headerless spreadsheet rows and quoted commas", () => {
    expect(pastedMembers("Ada\t35\tOkoro\nSam\t70\tVale\tVA2").valid[1]).toEqual({ name: "Sam", household: "Vale", code: "VA2", due: 7000 });
    expect(pastedMembers('"Okoro, Ada",35').valid[0].name).toBe("Okoro, Ada");
    expect(pastedMembers("Ada;35,50").valid[0].due).toBe(3550);
  });

  it("never drops invalid rows or accepts ambiguous payments without warning", () => {
    for (const bad of ["", "0", "1O.5O", "1.333", "45 more", "=100+2", "(10.45)"]) {
      const result = pastedMembers("Name\tDues\nFirst\t35\nSecond\t" + bad);
      expect(result.valid).toHaveLength(0);
      expect(result.error).toContain("Row 3");
    }
    expect(pastedMembers("Ada\t35\tOkoro\tM01\nBen\t35\tOkoro\tM-01").error).toContain("unique code");
    expect(pastedMembers("Ada\t35\tOkoro\tM01\tMore").error).toContain("extra columns");
    expect(pastedMembers("Name\tAmount\tDues\nAda\t35\t40").error).toContain("Two headings");
    expect(pastedMembers("Ada\t35\n".repeat(1501)).error).toContain("1,500");
  });
});
