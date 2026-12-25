import { describe, expect, it } from "vitest";
import { reportSnapshot } from "../shared/collections";
import { households } from "../src/lib/households";

const members = ["Ada", "Ben", "Chidi", "Dara", "Emeka", "Fola", "Grace"].map((name, index) => ({
  name, household: index === 0 ? "OKORO" : "Okoro", code: name, _id: name, due: 3500,
  mark: { checked: true, label: index < 4 ? "paid" : "unpaid" },
}));
const batch = { version: 2, solvedVersion: 2, complete: true };

describe("household balances", () => {
  it("keeps one family separate and follows three more members paying later", () => {
    const list = [...members, { ...members[0], _id: "solo", household: "" },
      { ...members[1], _id: "other", household: "Other family" }];
    const first = households(list, new Map(members.map((m, i) => [m._id, i === 0 ? 0 : m.due])));
    expect(first).toHaveLength(2);
    expect(first[0]).toMatchObject({ paid: 1, collected: 3500, outstanding: 21000 });
    const { balances } = reportSnapshot({ batch, members: list, transfers: [], run: null });
    const [family] = households(list, balances);
    expect(family.members).toHaveLength(7);
    expect(family).toMatchObject({ paid: 4, collected: 14000, outstanding: 10500, reviewing: 0 });
  });

  it("counts only verified individual amounts, including part payments", () => {
    const family = households(members, new Map([["Ada", 0], ["Ben", 2000], ["Dara", 3500]]))[0];
    expect(family).toMatchObject({ paid: 1, collected: 5000, outstanding: 5500, reviewing: 14000 });
  });

  it("keeps the full dues under review when a household split is unknown", () => {
    const list = members.slice(0, 2).map((member) => ({
      ...member, mark: { checked: true, label: "partPaid", paidBy: "transfer" },
    }));
    const transfers = [{ _id: "transfer", amount: 4000, reference: "OKORO", mark: { checked: true, label: "placed" } }];
    const { balances } = reportSnapshot({ batch, members: list, transfers, run: null });
    expect(households(list, balances)[0]).toMatchObject({ paid: 0, collected: 0, outstanding: 0, reviewing: 7000 });
  });
});
