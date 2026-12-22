import Papa from "papaparse";

export type Table = { name: string; headers: string[]; rows: Record<string, string>[] };

export function readCsv(file: File): Promise<Table> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim(),
      complete: (result) => {
        const headers = (result.meta.fields ?? []).filter(Boolean);
        if (!headers.length) reject(new Error("That file has no column headings."));
        else resolve({ name: file.name, headers, rows: result.data });
      },
      error: (err) => reject(err),
    });
  });
}

/** Guess which column holds a field from its heading. The treasurer can change every guess. */
export function guess(headers: string[], words: string[]): string {
  const lower = headers.map((h) => h.toLowerCase());
  for (const w of words) {
    const i = lower.findIndex((h) => h === w);
    if (i >= 0) return headers[i];
  }
  for (const w of words) {
    const i = lower.findIndex((h) => h.includes(w));
    if (i >= 0) return headers[i];
  }
  return "";
}

/** "1,250.00", "£70", "70" -> minor units. Returns 0 for anything that is not a positive amount. */
export function toMinor(text: string | undefined): number {
  if (!text) return 0;
  const cleaned = text.replace(/[^0-9.,-]/g, "");
  if (!cleaned || cleaned.startsWith("-")) return 0;
  const lastDot = cleaned.lastIndexOf("."), lastComma = cleaned.lastIndexOf(",");
  // The later of "." and "," is the decimal mark when it is followed by one or two digits.
  const mark = Math.max(lastDot, lastComma);
  const decimals = mark >= 0 ? cleaned.length - mark - 1 : 0;
  const number = mark >= 0 && decimals > 0 && decimals <= 2
    ? Number(cleaned.slice(0, mark).replace(/[.,]/g, "") + "." + cleaned.slice(mark + 1))
    : Number(cleaned.replace(/[.,]/g, ""));
  return Number.isFinite(number) && number > 0 ? Math.round(number * 100) : 0;
}

/**
 * True when a column of dates only makes sense month first (US style): some row
 * has a number above 12 in second place and none has one in first place.
 */
export function monthFirst(samples: (string | undefined)[]): boolean {
  let first = false, second = false;
  for (const sample of samples) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec((sample ?? "").trim());
    if (!m) continue;
    if (Number(m[1]) > 12) first = true;
    if (Number(m[2]) > 12) second = true;
  }
  return second && !first;
}

/** Accepts 2026-11-03, 03/11/2026 and 3-11-2026 (day first unless told otherwise). Anything else is kept as typed. */
export function toIsoDate(text: string | undefined, usStyle = false): string {
  const t = (text ?? "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
  if (parts) {
    const [day, month] = usStyle ? [parts[2], parts[1]] : [parts[1], parts[2]];
    return `${parts[3].length === 2 ? "20" + parts[3] : parts[3]}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return t.slice(0, 10);
}
