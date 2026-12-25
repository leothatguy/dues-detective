import { useMutation } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { bankImport, bankRow, validAmount } from "../../../shared/periodChanges";
import { bankRows, TRANSFER_FIELDS, useCsv } from "../../lib/csvFile";
import { money, plural, shortDate } from "../../lib/format";
import { BankRows, Drop } from "../CsvDrop";
import { useBoard, who } from "./context";
import { UpdateForm, type Changes } from "./UpdateForm";

const MAX_ROWS = 2500;

/** A newer export of the same account. The server sorts the rows again before it adds any. */
export default function BankImport(props: Changes) {
  const ctx = useBoard();
  const { busy, data: { batch, members, transfers } } = ctx;
  const add = useMutation(api.batches.addBankRows);
  const file = useCsv(TRANSFER_FIELDS);
  const [ticked, setTicked] = useState<string[]>([]);
  const read = useMemo(() => bankRows(file.table, file.map), [file.table, file.map]);
  const rows = useMemo(() => read.valid.map(bankRow).filter((row) => validAmount(row.amount)), [read]);
  const sorted = useMemo(() => bankImport(
    members.map((m) => ({ id: m._id, code: m.code, name: m.name, household: m.household, due: m.due })), transfers, rows,
  ), [members, transfers, rows]);

  // A tick belongs to one row of one file, so a replaced file starts clean.
  const sign = (i: number) => i + JSON.stringify(rows[i]);
  const separate = sorted.recorded.filter((r) => ticked.includes(sign(r.row))).map((r) => r.row);
  const count = sorted.fresh.length + separate.length;
  const room = MAX_ROWS - transfers.length;
  const ready = !!file.table && !file.reading && !file.error && !file.missing.length;

  return (
    <UpdateForm {...props} label={count ? `Add ${plural(count, "payment")}` : "Add payments"}
      disabled={!ready || !count || count > room}
      save={async () => {
        const result = await add({ batchId: batch._id, version: props.version, rows, separate });
        const repeats = result.repeated ? ` ${plural(result.repeated, "row")} already in this period.` : "";
        return { message: `${plural(result.added, "payment")} added to ${batch.period}.${repeats}`, view: "review" };
      }}
      summary={!ready ? <p>Choose the bank file to see which payments are new.</p> : (
        <>
          <p><strong>{plural(count, "new payment")}</strong>
            {sorted.repeated.length > 0 && ` · ${sorted.repeated.length} already in this period`}
            {sorted.recorded.length > separate.length && ` · ${sorted.recorded.length - separate.length} left out`}</p>
          {!count && <p className="text-amber">Nothing new: every row of this file is already here.</p>}
          {count > room && <p className="text-brick">This period has room for {plural(room, "more payment")}. Start a new period for the rest.</p>}
        </>
      )}>
      <p className="mt-3 text-soft">Add a newer export from the same account. Payments already in this period are left out, so the full statement is fine.</p>
      <div className="mt-4">
        <Drop title="Bank export" file={file} disabled={busy} skipped={read.skipped} limit={MAX_ROWS} compact>
          <BankRows rows={read.valid.slice(0, 10)} />
        </Drop>
      </div>
      {ready && sorted.recorded.length > 0 && (
        <fieldset className="mt-5 border-t border-rule pt-4">
          <legend className="font-semibold">{sorted.recorded.length === 1 ? "1 row looks" : `${sorted.recorded.length} rows look`} like a payment you entered</legend>
          <p className="mt-1 text-xs text-soft">Same date and amount as a payment recorded by hand. Tick a row only if it is separate money.</p>
          {sorted.recorded.map(({ row, transferId }) => {
            const entry = rows[row], twin = ctx.transfer.get(transferId);
            const credited = twin?.mark?.evidence === "answer" ? twin.mark.options[0]?.memberIds ?? [] : [];
            return (
              <label key={sign(row)} className="update-check">
                <input type="checkbox" checked={ticked.includes(sign(row))}
                  onChange={(e) => setTicked(e.target.checked ? [...ticked, sign(row)] : ticked.filter((id) => id !== sign(row)))} />
                <span>
                  <span className="text-ink">{shortDate(entry.date) || "No date"} · <span className="num">{money(entry.amount)}</span> · {entry.reference || entry.sender || "No reference"}</span>
                  <span className="block text-xs">Add as a separate payment{credited.length > 0 && `. You recorded this amount for ${who(ctx, credited)}`}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
    </UpdateForm>
  );
}
