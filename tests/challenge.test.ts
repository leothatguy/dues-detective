import { describe, expect, it } from "vitest";
import { checkFamily, dues, family } from "../shared/challenge";

describe("the Okoro family challenge", () => {
  it("keeps the first payment and waits for all three later names", () => {
    const start = checkFamily(0, []);
    expect(start).toMatchObject({ paid: 1, received: 3500, outstanding: 21000 });
    expect(start.reminders).toEqual(family.slice(1));

    const open = checkFamily(3, []);
    expect(open).toMatchObject({ paid: 1, received: 14000, matches: 20, reminders: [] });
    expect(open.outstanding).toBeUndefined();
    expect(checkFamily(3, ["Ben", "Chidi"])).toEqual(open);

    const confirmed = checkFamily(3, ["Ben", "Chidi", "Dara"]);
    expect(confirmed).toMatchObject({ paid: 4, received: 14000, outstanding: 10500 });
    expect(confirmed.reminders).toEqual(["Emeka", "Fola", "Grace"]);
    expect(checkFamily(3, ["Dara", "Fola", "Grace"]).reminders).toEqual(["Ben", "Chidi", "Emeka"]);
    expect(checkFamily(0, [])).toEqual(start);
  });

  it("detects reusing Ada and recalculates every transfer size after a correction", () => {
    const options = [0, 6, 15, 20, 15, 6, 1];
    for (let count = 1; count < family.length; count++) {
      const open = checkFamily(count, []);
      expect(open.matches).toBe(options[count]);
      const duplicate = checkFamily(count, family.slice(0, count));
      expect(duplicate).toMatchObject({ conflict: true, matches: 0, reminders: [] });
      expect(duplicate.outstanding).toBeUndefined();
      const fixed = checkFamily(count, family.slice(1, count + 1));
      expect(fixed.conflict).toBe(false);
      expect(fixed.reminders).toEqual(family.slice(1 + count));
      expect(fixed.outstanding).toBe((6 - count) * dues);
    }
    expect(checkFamily(6, [])).toMatchObject({ paid: 7, outstanding: 0, reminders: [] });
  });
});
