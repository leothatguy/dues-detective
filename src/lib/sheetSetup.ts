import { ConvexError } from "convex/values";

export type SheetAction = "connect" | "confirm" | "create" | "save";
export type SheetError = { message: string; checkConnection?: boolean };

export function sheetSetupError(action: SheetAction, error: unknown): SheetError {
  const message = error instanceof ConvexError && typeof error.data === "string"
    ? error.data : error instanceof Error ? error.message : "";
  if (message.includes("Google Sheets is not switched on")) {
    return { message: "Google Sheets is not switched on for this site yet." };
  }
  if (message.includes("Sign in as this group's treasurer")) {
    return { message: "Sign in as this group’s treasurer to manage Google Sheets." };
  }
  if (message.includes("Paste the full link")) return { message: "Paste the full link to a Google Sheet." };
  if (message.includes("already being created")) return { message: "A sheet is already being created for this group." };
  if (action === "create") {
    // Convex rejected the call before any request could reach Google.
    if (message.includes("Could not find public function for 'sheets:create'")) {
      return { message: "Sheet creation is unavailable on this server. No file was created. Try again later or use an existing sheet." };
    }
    if (message.includes("Connect Google first")) {
      return { message: "Connect Google before creating a sheet.", checkConnection: true };
    }
    // A lost response can still mean the file exists. Avoid encouraging a duplicate.
    return {
      message: "We couldn’t confirm the new sheet. Check Google Drive before trying again. If it’s there, use its link.",
      checkConnection: true,
    };
  }
  return { message: "Could not update Google Sheets. Check your connection and try again." };
}
