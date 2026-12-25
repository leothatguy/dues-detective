import Papa from "papaparse";
import { normalise } from "../../convex/matching";
import { amountInCents, periodKey, tidy } from "../../shared/periodChanges";

export { periodKey };

/** Keep a suggested month stable while someone is editing, including at month end. */
export function nextPeriod(existing: string[], today: Date) {
  const used = new Set(existing.map(periodKey));
  const month = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });
  for (let offset = 0; ; offset++) {
    const name = month.format(new Date(today.getFullYear(), today.getMonth() + offset, 1));
    if (!used.has(periodKey(name))) return name;
  }
}

export type FamilyEntry = { names: string; household: string; dues: string };
type Member = { name: string; household: string; code: string; due: number };
type Row = Member & { location: string };
type Preview = { valid: Member[]; error: string };
const invalid = (error: string): Preview => ({ valid: [], error });

/** Validate the whole list before saving. A dropped row would understate the dues. */
function preview(rows: Row[]): Preview {
  if (rows.length > 1500) return invalid("Use up to 1,500 members in one period.");
  const seen = new Map<string, string>();
  // Reserve codes first so a blank cell cannot take another member’s code.
  const codes = new Set<string>();
  for (const row of rows) {
    const { location, name, due, household, code } = row;
    if (!name || name.length > 80) return invalid(`${location} needs a member name of up to 80 characters.`);
    if (!due) return invalid(`${location} needs positive dues such as 35.00.`);
    if (household.length > 60) return invalid(`Shorten the household on ${location.toLowerCase()} to 60 characters.`);
    const person = JSON.stringify([name, household]).toUpperCase();
    if (seen.has(person)) return invalid(`${location} repeats ${seen.get(person)}. Use a distinct name or household.`);
    seen.set(person, location.toLowerCase());
    if (code) {
      const key = normalise(code).replace(/ /g, "") || code.toUpperCase();
      if (code.length > 24 || codes.has(key)) return invalid(`${location} needs a unique code of up to 24 characters. Leave it blank to assign one.`);
      codes.add(key);
    }
  }
  let serial = 0;
  const valid = rows.map(({ name, household, due, code }) => {
    if (!code) {
      do { code = "M" + String(++serial).padStart(3, "0"); } while (codes.has(code));
    }
    return { name, household, due, code };
  });
  return { valid, error: "" };
}

export function typedMembers(entries: FamilyEntry[]): Preview {
  const rows: Row[] = [];
  for (const [index, entry] of entries.entries()) {
    const where = entries.length > 1 ? `List ${index + 1}` : "This list";
    if (entry.names.includes("\t") || /[,;]\s*\d+(?:[.,]\d+)?(?:[,;]|$)/m.test(entry.names)) {
      return invalid(`${where} has spreadsheet columns. Choose Paste rows to include different amounts.`);
    }
    if (!entry.names.trim()) return entries.length > 1
      ? invalid(`${where} needs at least one name. You can also remove that list.`)
      : invalid("");
    const due = amountInCents(entry.dues);
    if (!due) return invalid(!entry.dues && entries.length === 1 ? "" : `${where} needs positive dues per person, such as 35.00.`);
    for (const [i, value] of entry.names.split(/\r\n?|\n/).entries()) {
      const name = tidy(value);
      if (name) rows.push({
        location: entries.length > 1 ? `${where}, line ${i + 1}` : `Line ${i + 1}`,
        name, household: tidy(entry.household), code: "", due,
      });
    }
  }
  return preview(rows);
}

const fields = {
  name: ["name", "member", "member name", "full name"],
  due: ["due", "dues", "amount", "amount due", "dues owed", "dues per person", "fee", "owes", "subscription"],
  household: ["household", "household name", "family", "family name", "group"],
  code: ["code", "member code", "member id", "id", "number", "no"],
};

// Spreadsheets can include currency signs and grouping separators. Reject
// formulas and stray characters rather than interpreting them as money.
function pastedAmount(cell: string) {
  let amount = cell.replace(/^\p{Sc}\s*/u, "");
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(amount)) amount = amount.replaceAll(",", "");
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(amount)) amount = amount.replaceAll(".", "");
  return amountInCents(amount);
}

export function pastedMembers(text: string): Preview {
  if (!text.trim()) return invalid("");
  const delimiter = text.includes("\t") ? "\t" : text.includes(";") ? ";" : ",";
  const parsed = Papa.parse<string[]>(text, { delimiter });
  if (parsed.errors.length) return invalid("Check the quotation marks around the pasted cells.");
  const start = parsed.data.findIndex((row) => row.some((s) => s.trim()));
  if (start < 0) return invalid("Paste at least one name and amount.");
  const headers = parsed.data[start].map(periodKey);
  const column = (field: keyof typeof fields) => headers.findIndex((s) => fields[field].includes(s));
  const hasHeader = column("name") !== -1 && column("due") !== -1;
  if (hasHeader && Object.values(fields).some((aliases) => headers.filter((h) => aliases.includes(h)).length > 1)) {
    return invalid("Two headings describe the same field. Keep one name, dues, household and code column.");
  }
  const name = hasHeader ? column("name") : 0;
  const due = hasHeader ? column("due") : 1;
  const household = hasHeader ? column("household") : 2;
  const code = hasHeader ? column("code") : 3;
  const rows: Row[] = [];
  for (let i = hasHeader ? start + 1 : start; i < parsed.data.length; i++) {
    const cells = parsed.data[i].map(tidy);
    if (!cells.some(Boolean)) continue;
    const location = `Row ${i + 1}`;
    if (cells.length > (hasHeader ? headers.length : 4)) return invalid(`${location} has extra columns. Check the column order or copy only the needed cells.`);
    rows.push({
      location, name: cells[name] ?? "", due: pastedAmount(cells[due] ?? ""),
      household: cells[household] ?? "", code: cells[code] ?? "",
    });
  }
  return rows.length ? preview(rows) : invalid("Include the member rows below the column headings.");
}
