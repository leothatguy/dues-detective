import { useState, type ReactNode } from "react";
import { TRANSFER_FIELDS, type useCsv } from "../lib/csvFile";
import { listNames, money, plural } from "../lib/format";
import { Button } from "./ui";
import "../pages/Files.css";

export function BankRows({ rows }: { rows: { date: string; amount: number; sender: string; reference: string }[] }) {
  return rows.map((t, i) => (
    <li key={i}>
      <span>{t.reference || "(blank reference)"}<span className="block text-sm text-soft">{[t.date || "No date", t.sender].filter(Boolean).join(" · ")}</span></span>
      <span className="num">{money(t.amount)}</span>
    </li>
  ));
}

export function Preview({ count, bank, expanded = true, children }: { count: number; bank?: boolean; expanded?: boolean; children: ReactNode }) {
  return (
    <details className="files-preview mt-1" open={expanded}>
      <summary>Preview {count > 10 ? "the first 10 rows" : plural(count, "row")}</summary>
      {bank && <p className="mb-1 text-xs text-soft">Dates are read day first unless the file shows month first.</p>}
      <ul>{children}</ul>
    </details>
  );
}

export function Drop({ title, file, disabled, skipped, limit, compact, children }: {
  title: string; file: ReturnType<typeof useCsv>; disabled: boolean; skipped: number[]; limit: number; compact?: boolean; children: ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  const { table, map, missing, error } = file;
  const bank = file.fields === TRANSFER_FIELDS;
  const locked = disabled || file.reading;
  const usable = (table?.rows.length ?? 0) - skipped.length;
  const reason = bank ? "Only payments above zero are included." : "Each member needs a name and an amount due above zero.";

  return (
    <>
      <label
        className={`files-drop${table ? " has-table" : ""}${dragging ? " dragging" : ""}`}
        onDragOver={(e) => { e.preventDefault(); if (!locked) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (!locked) void file.load(e.dataTransfer.files[0]); }}
      >
        <input type="file" accept=".csv,text/csv" className="sr-only" aria-label={`${title} CSV`} disabled={locked}
          onChange={(e) => { void file.load(e.target.files?.[0]); e.target.value = ""; }} />
        {table && <span className="max-w-full font-medium">{table.name}</span>}
        <span className="font-medium text-action">{file.reading ? "Reading…" : table ? "Replace CSV" : "Choose a CSV file"}</span>
        {!table && <span className="text-sm text-soft">or drop it here</span>}
      </label>
      {error && (
        <div className="mt-3 text-sm text-brick" role="alert">
          {error}
          {table && <div className="mt-2"><Button size="sm" onClick={file.keep}>Keep previous file</Button></div>}
        </div>
      )}
      {table && (
        <>
          <fieldset disabled={locked} className="mt-5 min-w-0 space-y-2">
            <legend className="mb-2 font-medium">Check the columns</legend>
            {file.fields.map((field) => (
              <label key={field.id} className="files-map">
                <span>{field.label}{!field.required && <span className="text-soft"> (optional)</span>}</span>
                <select className="files-field" value={map[field.id] ?? ""} aria-invalid={field.required && !map[field.id]}
                  onChange={(e) => file.setMap({ ...map, [field.id]: e.target.value })}>
                  <option value="">{field.required ? "Choose a column" : "Not in this file"}</option>
                  {table.headers.map((heading) => <option key={heading} value={heading}>{heading}</option>)}
                </select>
              </label>
            ))}
          </fieldset>
          <div className="perforation my-4" aria-hidden="true" />
          <div className="text-sm" role="status">
            {missing.length ? (
              <p className="text-brick">Choose a column for {listNames(missing)}.</p>
            ) : (
              <>
                <p className="font-medium">{usable} of {table.rows.length} rows usable</p>
                {usable > limit && <p className="mt-1 text-brick">Split this file into lists of up to {limit.toLocaleString("en")} rows.</p>}
                {skipped.length > 0 && (
                  <p className="mt-1 text-amber">
                    Skipped {skipped.length === 1 ? "data row" : "data rows"} {skipped.slice(0, 8).join(", ")}{skipped.length > 8 ? ` and ${skipped.length - 8} more` : ""}. {reason}
                  </p>
                )}
                {bank && !map.reference && <p className="mt-1 text-amber">Without a reference column, any member with matching dues could fit.</p>}
              </>
            )}
          </div>
          {!missing.length && usable > 0 && <Preview count={usable} bank={bank} expanded={!compact}>{children}</Preview>}
        </>
      )}
    </>
  );
}
