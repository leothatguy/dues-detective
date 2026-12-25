import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { bankRows, balanceRows, memberRows, savedRows } from "../src/lib/exportRows";
import { csvText } from "../src/lib/format";

const member = { name: "Ada Okoro", code: "K1", household: "Okoro", due: 125000 };
const transfer = { date: "2026-11-02", amount: 120000, sender: "K. Okoro", reference: "K1" };
const ledger = {
  batch: { version: 2, solvedVersion: 2, complete: true },
  run: null,
  members: [{ ...member, _id: "first", mark: { checked: true, label: "partPaid", paidBy: "a" } }],
  transfers: [{ ...transfer, _id: "a", mark: { label: "placed", checked: true } }],
};

describe("current and frozen CSV files", () => {
  it("exports upload-ready columns using plain decimal amounts and no internal fields", () => {
    expect(memberRows(ledger.members)).toEqual([
      ["Code", "Name", "Household", "Due"],
      ["K1", "Ada Okoro", "Okoro", "1250.00"],
    ]);
    expect(bankRows(ledger.transfers)).toEqual([
      ["Date", "Amount", "Sender", "Reference"],
      ["2026-11-02", "1200.00", "K. Okoro", "K1"],
    ]);
    const saved = { ...member, status: "Not paid", reason: "Earlier copy", note: "Private note" };
    expect(savedRows([saved])).toEqual([
      ["Code", "Member", "Household", "Due", "Status", "Reason"],
      ["K1", "Ada Okoro", "Okoro", "1250.00", "Not paid", "Earlier copy"],
    ]);
  });

  it("distinguishes paid, part paid, unpaid and unknown amounts", () => {
    const other = (label: string) => ({ ...member, _id: label, mark: { checked: true, label } });
    const data = { ...ledger, members: [...ledger.members, other("paid"), other("unpaid"), other("depends")] };
    expect(balanceRows(data).map((row) => row.slice(3))).toEqual([
      ["Due", "Paid", "Remaining", "Status"],
      ["1250.00", "1200.00", "50.00", "Part paid"],
      ["1250.00", "1250.00", "0.00", "Paid"],
      ["1250.00", "0.00", "1250.00", "Not paid"],
      ["1250.00", "", "", "Undecided"],
    ]);
    const disputed = { ...data, run: { status: "disagreed", batchVersion: 2 } };
    for (const row of balanceRows(disputed).slice(1)) expect(row.slice(4, 6)).toEqual(["", ""]);
  });

  it("exports the total for confirmed instalments and leaves the bank rows separate", () => {
    const first = { ...ledger.transfers[0], amount: 40000 };
    const second = { ...first, _id: "b", date: "2026-11-17", amount: 30000 };
    const combined = {
      ...ledger,
      members: [{ ...ledger.members[0], mark: { ...ledger.members[0].mark, confirmedTotal: 70000 } }],
      transfers: [first, second],
    };
    expect(balanceRows(combined)[1].slice(3)).toEqual(["1250.00", "700.00", "550.00", "Part paid"]);
    expect(bankRows(combined.transfers).slice(1).map((row) => row[1])).toEqual(["400.00", "300.00"]);
  });

  it("keeps shared partial amounts blank when there is no verified split", () => {
    const members = [...ledger.members, { ...ledger.members[0], _id: "second", code: "K2", name: "Ben Okoro" }];
    for (const row of balanceRows({ ...ledger, members }).slice(1)) {
      expect(row.slice(4)).toEqual(["", "", "Part paid"]);
    }
  });

  it("keeps CSV cells intact and treats formula-like text as text", () => {
    const fields = ['River, "North"', "Line one\rLine two", "Ada\nOkoro", "  =1+1", "+12", "@club", "-42", "＝2", "12.50"];
    const parsed = Papa.parse<string[]>(csvText([fields]), { delimiter: ",", newline: "\r\n" });
    expect(parsed.errors).toEqual([]);
    expect(parsed.data[0]).toEqual([...fields.slice(0, 3), "'  =1+1", "'+12", "'@club", "'-42", "'＝2", "12.50"]);
  });
});
