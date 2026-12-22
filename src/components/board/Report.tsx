import { useConvex, useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ago, downloadCsv, money, plural } from "../../lib/format";
import { Button, Chip } from "../ui";
import { useBoard } from "./context";

/** Freeze a numbered report, download it as CSV, and (when a sheet is connected) see it written to Google Sheets. */
export function Report() {
  const { data, token } = useBoard();
  const convex = useConvex();
  const create = useMutation(api.reports.create);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const undecided = data.members.filter((m) => m.mark?.label === "depends" || m.mark?.label === "conflict").length;

  const freeze = async () => {
    setWorking(true); setError("");
    try { await create({ batchId: data.batch._id, demoToken: token }); }
    catch (e) { setError(e instanceof Error ? e.message.replace(/^.*ConvexError: /s, "") : "Could not write the report."); }
    finally { setWorking(false); }
  };
  const csv = async (reportId: Id<"reports">) => {
    const report = await convex.query(api.reports.get, { reportId, demoToken: token });
    if (!report) return;
    downloadCsv(`dues-report-${report.number}.csv`, [
      ["Code", "Member", "Household", "Due", "Status", "Reason"],
      ...report.rows.map((r) => [r.code, r.name, r.household, money(r.due), r.status, r.reason]),
    ]);
  };

  return (
    <div className="px-1 py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-xl text-sm leading-relaxed text-soft">
          A report is a frozen, numbered copy of who is paid, not paid and undecided, with the reason beside each name.
          Later answers do not change it.{" "}
          {undecided > 0 && <strong className="font-medium text-amber">{plural(undecided, "member")} would be listed as undecided right now.</strong>}
        </p>
        <Button kind="primary" disabled={working} onClick={() => void freeze()}>{working ? "Writing…" : "Write report"}</Button>
      </div>
      {error && <p className="mt-3 text-sm text-brick">{error}</p>}
      {!data.canWriteSheet && (
        <p className="mt-3 text-xs text-faint">
          {data.isDemo ? "The Google Sheet for demo reports is not connected in this build, so reports are CSV only." : "Connect a Google Sheet on your group page to also get each report as a new tab."}
        </p>
      )}

      <ul className="mt-5 space-y-3">
        {data.reports.map((r) => (
          <li key={r._id} className="rise rounded-xl border border-rule bg-sheet p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="num font-medium">{r.number}</span>
              <span className="text-xs text-faint">{ago(r._creationTime)} · {r.createdByName} · {plural(r.rowCount, "member")}</span>
              <span className="flex-1" />
              {r.sheet === "writing" && <Chip tone="amber">Writing to Google Sheets…</Chip>}
              {r.sheet === "written" && r.sheetUrl && (
                <a href={r.sheetUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-pine underline underline-offset-2">Open in Google Sheets</a>
              )}
              {r.sheet === "failed" && <Chip tone="brick" title={r.sheetError}>Sheet not written</Chip>}
              <Button size="sm" onClick={() => void csv(r._id)}>Download CSV</Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Chip tone="pine">Paid {r.totals.paid}</Chip>
              {r.totals.partPaid > 0 && <Chip tone="amber">Part paid {r.totals.partPaid}</Chip>}
              <Chip tone="brick">Not paid {r.totals.unpaid}</Chip>
              {r.totals.undecided > 0 && <Chip tone="amber">Undecided {r.totals.undecided}</Chip>}
              <Chip tone="plain">Collected <span className="num">{money(r.totals.collected)}</span></Chip>
            </div>
            {r.sheet === "failed" && <p className="mt-2 text-xs text-brick">{r.sheetError}</p>}
          </li>
        ))}
        {!data.reports.length && <li className="rounded-xl border border-dashed border-rule-strong p-6 text-center text-sm text-soft">No report yet.</li>}
      </ul>
    </div>
  );
}
