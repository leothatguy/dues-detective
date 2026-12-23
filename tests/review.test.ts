import { describe, expect, it } from "vitest";
import type { Id } from "../convex/_generated/dataModel";
import { choiceKey, reviewOptions } from "../src/components/board/review";

const a = "one" as Id<"members">;
const b = "two" as Id<"members">;
const household = { memberIds: [a, b], part: false, settles: 2 };
const single = { memberIds: [a], part: false, settles: 1 };
const partial = { ...single, part: true };
const question = { options: [household, single, partial] };

describe("the question after a background check", () => {
  it("removes only the ruled-out household, even if the names come back in reverse order", () => {
    const options = reviewOptions(question, {
      label: "needsQuestion",
      options: [{ memberIds: [b, a], part: false, possible: false }, { ...single, possible: null }],
    });
    expect(options).toEqual([single, partial]);
    expect(choiceKey(single)).not.toBe(choiceKey(partial));
  });
  it("hides an old question when the transfer has been placed or has no current label", () => {
    expect(reviewOptions(question, { label: "placed", options: [{ ...single, possible: true }] })).toEqual([]);
    expect(reviewOptions(question, null)).toEqual([]);
  });
  it("keeps the explicit non-dues action separate from the household choices", () => {
    const notDues = { memberIds: [], part: false, settles: 0 };
    const options = reviewOptions({ options: [notDues, single, partial] }, {
      label: "needsQuestion",
      options: [{ ...single, possible: false }, { ...partial, possible: true }],
    });
    expect(options).toEqual([partial]);
  });
});
