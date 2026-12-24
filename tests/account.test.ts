import { describe, expect, it } from "vitest";
import { accountLabel } from "../src/lib/account";

describe("account label", () => {
  it("uses the first and last initials and keeps the full name", () => {
    expect(accountLabel(" Ada Louise Cole ", "ac@example.com")).toEqual({ label: "Ada Louise Cole", initials: "AC" });
  });

  it("handles a single name and accented initials", () => {
    expect(accountLabel("Kai", "").initials).toBe("K");
    expect(accountLabel("e\u0301va   Díaz", "").initials).toBe("ÉD");
  });

  it("keeps email addresses out of the closed header", () => {
    const email = "treasurer@example.com";
    expect(accountLabel(email, email)).toEqual({ label: "Account", initials: "T" });
    expect(accountLabel("", email)).toEqual({ label: "Account", initials: "T" });
    expect(accountLabel("", "")).toEqual({ label: "Account", initials: "?" });
  });
});
