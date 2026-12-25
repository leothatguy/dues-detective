import { useConvex, useMutation, usePaginatedQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { balanceRows, bankRows, memberRows, savedRows } from "../../lib/exportRows";
import { downloadCsv, listNames, money, plural } from "../../lib/format";
import { go } from "../../lib/router";
import { Button, ButtonRow, OpenSheetButton } from "../ui";
import { type BoardData, useBoard } from "./context";

type Snapshot = BoardData["reports"][number];
function fileName(period: string, kind: string) {
  const title = period.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return `dues-${title ? title + "-" : ""}${kind}.csv`;
}

const savedAt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function Report() {
  const { data, statement, token, busy, withWrite } = useBoard();
  const create = useMutation(api.reports.create);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedId, setSavedId] = useState<Id<"reports">>();
  const saved = data.reports.find((report) => report._id === savedId);
  const { version, solvedVersion } = data.batch;
  const ready = solvedVersion === version;
  const { disputed, totals: { undecided }, reviewNames } = statement;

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
      <section className="mb-6" aria-labelledby="current-files">
        <h2 id="current-files" className="text-2xl font-semibold tracking-tight">Export current data</h2>
        <p className="mt-1 max-w-prose text-sm text-soft">
          Download a CSV for {data.batch.period}. Unconfirmed amounts stay blank. You can reuse the member list and bank rows.
        </p>
        <ButtonRow className="mt-3">
          <Button kind="primary" size="sm" disabled={!ready || disputed || busy}
            onClick={() => downloadCsv(fileName(data.batch.period, `balances-v${version}`), balanceRows(data))}>
            Balances CSV
          </Button>
          <Button size="sm" disabled={busy}
            onClick={() => downloadCsv(fileName(data.batch.period, `members-v${version}`), memberRows(data.members))}>
            Member list CSV
          </Button>
          <Button size="sm" disabled={busy}
            onClick={() => downloadCsv(fileName(data.batch.period, `bank-v${version}`), bankRows(data.transfers))}>
            Bank rows CSV
          </Button>
        </ButtonRow>
      </section>

      <h3 className="font-semibold tracking-tight">Keep a copy of this period</h3>
      <p className="mt-1 max-w-prose text-sm leading-relaxed text-soft">
        A saved report keeps today’s payment status and explanation for each member, even if someone pays later.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-y border-rule py-4">
        <div className="min-w-0 flex-1 basis-72 text-sm leading-relaxed">
          <p className="font-semibold">Version {version} · {plural(data.members.length, "member")}</p>
          {!ready ? (
            <p role="status">Waiting for this period to finish updating.</p>
          ) : disputed ? (
            <p role="alert" className="text-brick">The two checks disagree. Review this period before saving a report.</p>
          ) : (undecided > 0 || reviewNames.length > 0) && (
            <div className="text-amber">
              {undecided > 0 && <p>{plural(undecided, "member")} would be listed as undecided.</p>}
              {reviewNames.length > 0 && (
                <p>Review unmatched transfers for {reviewNames.length > 3 ? plural(reviewNames.length, "member") : listNames(reviewNames)} before requesting payment.</p>
              )}
            </div>
          )}
          <p className="mt-1 text-soft">
            {data.canWriteSheet
              ? data.isDemo
                ? "Saving a report can also send these fictional rows to a new tab in the shared demo Google Sheet."
                : "Saving a report also requests a new tab in your group’s connected Google Sheet."
              : data.isDemo
                ? "CSV only. Google Sheets is unavailable for this demo."
                : <>You can download a saved copy as CSV. To also write to Google Sheets, set it up in <a className="font-medium text-action underline underline-offset-2" href="/groups" onClick={(event) => { event.preventDefault(); go("/groups"); }}>My groups</a>.</>}
          </p>
        </div>
        <Button kind="primary" disabled={!ready || disputed || saving || busy} onClick={() => void withWrite(freeze)}>
          {saving ? "Saving report…" : "Save report"}
        </Button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-brick">{error}</p>}
      <p className="text-sm font-medium text-pine not-empty:mt-3" role="status">
        {saved && <>Report <span className="num">{saved.number}</span> saved. Your CSV is ready.</>}
      </p>

      <h3 className="mt-7 mb-3 font-semibold tracking-tight">Saved reports</h3>
      {!data.reports.length ? (
        <p className="text-sm text-soft">No reports yet. Each saved copy will have its own CSV download.</p>
      ) : data.reports.length < 10 ? (
        <ReportList reports={data.reports} />
      ) : (
        <ReportHistory />
      )}
    </section>
  );
}

function ReportList({ reports }: { reports: Snapshot[] }) {
  return (
    <ul className="space-y-4">
      {reports.map((report) => <SavedReport key={report._id} report={report} />)}
    </ul>
  );
}

/** The board already has the latest ten. Subscribe to history only once
 * the batch could have older copies, and keep the first page visible. */
function ReportHistory() {
  const { data, token } = useBoard();
  const { results, status, loadMore } = usePaginatedQuery(
    api.reports.history, { batchId: data.batch._id, demoToken: token }, { initialNumItems: 10 },
  );
  return (
    <>
      <ReportList reports={status === "LoadingFirstPage" ? data.reports : results} />
      {status !== "Exhausted" && (
        <Button className="mt-4" disabled={status !== "CanLoadMore"} onClick={() => loadMore(10)}>
          {status === "CanLoadMore" ? "Load older reports" : "Checking for older reports…"}
        </Button>
      )}
    </>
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
        setError("This report is no longer available. Reopen the period to check your access.");
        return;
      }
      downloadCsv(fileName(data.batch.period, `report-${snapshot.number}`), savedRows(snapshot.rows));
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
      <ButtonRow className="justify-between gap-x-1">
        <div role="status" className="min-w-0 max-w-full text-sm text-soft">
          {report.sheet === "none" && "CSV only"}
          {report.sheet === "writing" && "Writing to Google Sheets…"}
          {report.sheet === "written" && (report.sheetUrl ? (
            <OpenSheetButton href={report.sheetUrl} kind="link" />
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
      </ButtonRow>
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
