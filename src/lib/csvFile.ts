import { useState } from "react";
import { guess, monthFirst, readCsv, type Table, toIsoDate, toMinor } from "./csv";

export const MEMBER_FIELDS = [
  { id: "name", label: "Member name", words: ["name", "member", "full name"], required: true },
  { id: "due", label: "Amount due", words: ["due", "amount", "fee", "owes", "subscription"], required: true },
  { id: "code", label: "Member code", words: ["code", "member id", "id", "number", "no"], required: false },
  { id: "household", label: "Household or group", words: ["household", "family", "group"], required: false },
] as const;
export const TRANSFER_FIELDS = [
  { id: "date", label: "Date", words: ["date", "posted", "value date"], required: true },
  { id: "amount", label: "Amount received", words: ["credit", "amount", "paid in", "money in", "value"], required: true },
  { id: "reference", label: "Reference", words: ["reference", "ref", "description", "narrative", "details", "memo"], required: false },
  { id: "sender", label: "Sender name", words: ["sender", "payer", "from", "counterparty", "name"], required: false },
] as const;

/** Keep a failed replacement separate from the last file the treasurer reviewed. */
export function useCsv(fields: typeof MEMBER_FIELDS | typeof TRANSFER_FIELDS) {
  const [table, setTable] = useState<Table | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");

  const load = async (file?: File) => {
    if (!file || reading) return;
    setError("");
    setReading(true);
    try {
      if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") {
        setError("Choose a CSV file. Export it as CSV from your spreadsheet or bank first.");
        return;
      }
      const next = await readCsv(file);
      if (!next.rows.length) {
        setError("This file has no data rows. Include the column headings and at least one row.");
        return;
      }
      setTable(next);
      setMap(Object.fromEntries(fields.map((f) => [f.id, guess(next.headers, [...f.words])])));
    } catch (e) {
      setError(e instanceof Error && e.message.includes("no column headings")
        ? "This file needs a header row with the column names."
        : "Could not read this file. Check the CSV and try again.");
    } finally {
      setReading(false);
    }
  };
  const missing = fields.filter((f) => f.required && !map[f.id]).map((f) => f.label);
  return { table, fields, map, setMap, load, reading, missing, error, keep: () => setError("") };
}

// A CSV can have an unnamed column. Unmapped fields must stay empty even then.
export function cell(row: Record<string, string>, column: string) {
  return column ? row[column] ?? "" : "";
}

export function parsedRows<T>(rows: T[], usable: (row: T) => boolean) {
  const skipped: number[] = [];
  const valid = rows.filter((row, i) => {
    if (usable(row)) return true;
    skipped.push(i + 1);
    return false;
  });
  return { valid, skipped };
}

/** Read the mapped columns of a bank export. Rows without a positive amount are skipped. */
export function bankRows(table: Table | null, map: Record<string, string>) {
  const rows = table?.rows ?? [];
  const usDates = monthFirst(rows.map((r) => cell(r, map.date)));
  return parsedRows(rows.map((r) => ({
    date: toIsoDate(cell(r, map.date), usDates), amount: toMinor(cell(r, map.amount)),
    sender: cell(r, map.sender), reference: cell(r, map.reference),
  })), (t) => t.amount > 0);
}
