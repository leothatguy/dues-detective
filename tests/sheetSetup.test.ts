import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { sheetSetupError } from "../src/lib/sheetSetup";

describe("Google Sheet setup errors", () => {
  it("recognizes the missing action before sending the treasurer to Drive", () => {
    const failure = new Error("[CONVEX A(sheets:create)] Server Error\nCould not find public function for 'sheets:create'.");
    const error = sheetSetupError("create", failure);
    expect(error.message).toContain("No file was created");
    expect(error.message).not.toMatch(/Drive|CONVEX|sheets:create/);
    expect(error.checkConnection).toBeFalsy();
  });

  it("keeps the duplicate warning if a request may have reached Google", () => {
    for (const failure of [
      new Error("Connection lost"),
      new Error("Could not find public function for 'someOtherFunction'."),
      new ConvexError("Could not confirm the new sheet. Check Google Drive before trying again."),
    ]) {
      const error = sheetSetupError("create", failure);
      expect(error.message).toContain("Check Google Drive before trying again");
      expect(error.message).not.toContain("No file was created");
      expect(error.checkConnection).toBe(true);
    }
  });

  it("distinguishes an expired connection from an operation in progress", () => {
    const disconnected = sheetSetupError("create", new ConvexError("Connect Google first."));
    expect(disconnected.checkConnection).toBe(true);
    expect(disconnected.message).not.toContain("Drive");
    const pending = sheetSetupError("create", new ConvexError("A sheet is already being created for this group."));
    expect(pending.message).toContain("already being created");
    expect(pending.checkConnection).toBeFalsy();
  });
});
