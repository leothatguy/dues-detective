import { describe, expect, it } from "vitest";
import { payerQuestion } from "../src/lib/payerQuestion";

const payment = { date: "2026-11-02", amount: 10500, reference: "GARCIA", sender: "Private sender" };

describe("asking the payer", () => {
  it("identifies the transfer without disclosing the sender or suggesting who paid", () => {
    const draft = payerQuestion("Riverside", "November 2026", payment);
    expect(draft).toContain("November 2026 dues for Riverside");
    expect(draft).toContain("105.00 on 2 Nov with the reference “GARCIA”");
    expect(draft).toContain("whose dues");
    expect(draft).not.toContain(payment.sender);
  });

  it("can ask about an amount with no date, reference or named period", () => {
    const draft = payerQuestion("Oak Club", "This period", { date: "", amount: 125000, reference: "" });
    expect(draft).toContain("checking dues for Oak Club. We received 1,250.00.");
    expect(draft).not.toMatch(/reference|undefined/);
  });

  it("keeps short member codes but omits likely bank details and links", () => {
    const ask = (reference: string) => payerQuestion("Oak Club", "June", { ...payment, reference });
    expect(ask("M014")).toContain("M014");
    for (const reference of ["ACCT 1234", "GB 1234 5678", "PIN 0000", "OTP1234", "12345679", "https://example.com", "name@example.com"]) {
      expect(ask(reference)).not.toContain(reference);
    }
  });
});
