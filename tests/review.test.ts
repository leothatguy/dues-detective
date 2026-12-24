import { describe, expect, it } from "vitest";
import type { Id } from "../convex/_generated/dataModel";
import { choiceKey, placedChoice, reviewOptions } from "../src/components/board/review";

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

describe("direct confirmation", () => {
  const match = { memberIds: [a, b], part: false, possible: true };
  const other = { memberIds: [b], part: true, possible: false };
  const mark = { label: "placed" as const, checked: true, options: [match, other] };

  it("preselects a single proven placement even when a second match was ruled out", () => {
    expect(placedChoice(mark, false)).toEqual(match);
  });

  it("requires a choice when several matches or an exclusion remain possible", () => {
    for (const alternative of [{ ...other, possible: true }, { ...other, possible: null }, { ...match, memberIds: [] }]) {
      expect(placedChoice({ ...mark, options: [match, alternative] }, false)).toBeUndefined();
    }
  });

  it("never defaults to excluding a transfer or guessing an unverified answer", () => {
    const one = { ...mark, options: [match] };
    expect(placedChoice({ ...one, options: [{ ...match, memberIds: [] }] }, false)).toBeUndefined();
    expect(placedChoice({ ...one, options: [{ ...match, possible: null }] }, false)).toBeUndefined();
    expect(placedChoice({ ...one, checked: false }, false)).toBeUndefined();
    expect(placedChoice({ ...one, label: "needsQuestion" }, false)).toBeUndefined();
    expect(placedChoice({ ...one, label: "conflict" }, false)).toBeUndefined();
    expect(placedChoice(one, true)).toBeUndefined();
    expect(placedChoice(null, false)).toBeUndefined();
  });
});
