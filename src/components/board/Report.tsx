import { useConvex, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { downloadCsv, money, plural } from "../../lib/format";
import { go } from "../../lib/router";
import { Button } from "../ui";
import { type BoardData, useBoard } from "./context";

type Snapshot = BoardData["reports"][number];
const savedAt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function Report() {
  const { data, token, busy, withWrite } = useBoard();
  const create = useMutation(api.reports.create);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedId, setSavedId] = useState<Id<"reports">>();
  const saved = data.reports.find((report) => report._id === savedId);
  const { version, solvedVersion } = data.batch;
  const ready = solvedVersion === version;
  const undecided = data.members.filter((m) => m.mark?.label === "depends" || m.mark?.label === "conflict").length;
  const disputed = data.run?.batchVersion === version && data.run.status === "disagreed";

  const freeze = async () => {
    setSaving(true);
    setError("");
    setSavedId(undefined);
    try {
      setSavedId(await create({ batchId: data.batch._id, demoToken: token }));
    } catch (e) {
      setError(e instanceof ConvexError && typeof e.data === "string"
        ? e.data
        : "Could not save the report. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="Member reports" className="py-6 [overflow-wrap:anywhere]">
      <h2 className="text-2xl font-semibold tracking-tight">Member report</h2>
      <p className="mt-1 max-w-prose text-sm leading-relaxed text-soft">
        Save a numbered copy of each member’s dues, payment status and reason. Later answers won’t change it.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-y border-rule py-4">
        <div className="min-w-0 flex-1 basis-72 text-sm leading-relaxed">
          <p className="font-semibold">Batch version {version} · {plural(data.members.length, "member")}</p>
          {!ready ? (
            <p role="status">Waiting for this batch to finish updating.</p>
          ) : (
            <>
              {undecided > 0 && <p className="text-amber">{plural(undecided, "member")} would be listed as undecided.</p>}
              {disputed && <p className="text-brick">The two solvers disagree. Review the affected payments before sharing.</p>}
            </>
          )}
          <p className="mt-1 text-soft">
            {data.canWriteSheet
              ? data.isDemo
                ? "Writing a report can also send these fictional rows to a new tab in the shared demo Google Sheet."
                : "Writing a report also requests a new tab in your group’s connected Google Sheet."
              : data.isDemo
                ? "CSV only. Google Sheets is unavailable for this demo."
                : <>CSV only. For future reports, create or link a Google Sheet in <a className="font-medium text-action underline underline-offset-2" href="/groups" onClick={(event) => { event.preventDefault(); go("/groups"); }}>My groups</a>.</>}
          </p>
        </div>
        <Button kind="primary" disabled={!ready || saving || busy} onClick={() => void withWrite(freeze)}>
          {saving ? "Saving report…" : "Write report"}
        </Button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-brick">{error}</p>}
      <p className="text-sm font-medium text-pine not-empty:mt-3" role="status">
        {saved && <>Report <span className="num">{saved.number}</span> saved. Your CSV is ready.</>}
      </p>

      <h3 className="mt-7 mb-3 font-semibold tracking-tight">{data.reports.length === 10 ? "10 most recent reports" : "Saved reports"}</h3>
      {data.reports.length ? (
        <ul className="space-y-4">
          {data.reports.map((report) => <SavedReport key={report._id} report={report} />)}
        </ul>
      ) : (
        <p className="text-sm text-soft">No reports yet. Each saved copy will have its own CSV download.</p>
      )}
    </section>
  );
}

function SavedReport({ report }: { report: Snapshot }) {
  const { data, token } = useBoard();
  const convex = useConvex();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const { totals } = report;

  const csv = async () => {
    setDownloading(true);
    setError("");
    try {
      const snapshot = await convex.query(api.reports.get, { reportId: report._id, demoToken: token });
      if (!snapshot) {
        setError("This report is no longer available. Reopen the batch to check your access.");
        return;
      }
      downloadCsv(`dues-report-${snapshot.number}.csv`, [
        ["Code", "Member", "Household", "Due", "Status", "Reason"],
        ...snapshot.rows.map((r) => [r.code, r.name, r.household, money(r.due), r.status, r.reason]),
      ]);
    } catch {
      setError("Could not download this CSV. Check your connection and try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <li className="rise relative rounded-xl rounded-tr-none bg-sheet p-4 ring-1 ring-rule sm:p-6">
      <svg aria-hidden="true" className="absolute -top-px -right-px" width="26" height="26" viewBox="0 0 26 26">
        <path fill="var(--color-paper)" d="M0 0h26v26Z" />
        <path fill="var(--color-tint)" d="M0 0 26 26H5q-5 0-5-5Z" />
        <path stroke="var(--color-rule-strong)" fill="none" d="M.5.5 25.5 25.5" />
      </svg>
      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 pr-4">
        <h4 className="num text-xl font-medium tracking-tight text-action">{report.number}</h4>
        <p className="text-sm text-soft">
          {report.batchVersion !== data.batch.version ? "Earlier copy" : "Saved copy"} · Version {report.batchVersion}
        </p>
      </div>
      <p className="mt-1 text-sm text-soft">
        <time dateTime={new Date(report._creationTime).toISOString()}>{savedAt.format(report._creationTime)}</time>
        {" · "}{report.createdByName} · {plural(report.rowCount, "member")}
      </p>
      <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
        <Total label="Paid" value={totals.paid} />
        {totals.partPaid > 0 && <Total label="Part paid" value={totals.partPaid} />}
        <Total label="Not paid" value={totals.unpaid} />
        <Total label="Undecided" value={totals.undecided} />
        <Total label="Collected" value={money(totals.collected)} />
      </dl>
      <div className="perforation my-4" aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="status" className="min-w-0 flex-1 basis-48 text-sm text-soft">
          {report.sheet === "none" && "CSV only"}
          {report.sheet === "writing" && "Writing to Google Sheets…"}
          {report.sheet === "written" && (report.sheetUrl ? (
            <a href={report.sheetUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-medium text-action underline underline-offset-4">
              Open in Google Sheets <span aria-hidden="true">↗</span>
            </a>
          ) : "Saved to Google Sheets. No link available.")}
          {report.sheet === "failed" && (
            <p className="text-brick">
              Sheet not written. {report.sheetError?.includes("GOOGLESHEETS_VALUES_UPDATE") && "The new tab may be empty. "}
              The CSV is still available.
              {!data.isDemo && " Check the Google account and sheet link in My groups."}
            </p>
          )}
        </div>
        <Button
          size="sm" disabled={downloading} aria-busy={downloading}
          aria-label={`${downloading ? "Downloading" : "Download"} CSV for ${report.number}`}
          onClick={() => void csv()}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" aria-hidden="true">
            <path d="M8 1.5v9m-3.5-3 3.5 3.5 3.5-3.5M2 11.5v2q0 1 1 1h10q1 0 1-1v-2" />
          </svg>
          {downloading ? "Downloading…" : "Download CSV"}
        </Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-brick">{error}</p>}
    </li>
  );
}

function Total({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.8125rem] text-soft">{label}</dt>
      <dd className="num mt-1 text-lg font-medium tracking-tight">{value}</dd>
    </div>
  );
}
