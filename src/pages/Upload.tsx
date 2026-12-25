import { ConvexError } from "convex/values";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { demoMembers, demoTransfers } from "../../shared/demoBatch";
import { Button, ButtonRow } from "../components/ui";
import { guess, monthFirst, readCsv, type Table, toIsoDate, toMinor } from "../lib/csv";
import { downloadCsv, listNames, money, plural } from "../lib/format";
import { useGroups } from "../lib/useGroups";
import { useSession } from "../lib/useSession";
import { go } from "../lib/router";
import { tidy } from "../../shared/periodChanges";
import { nextPeriod, pastedMembers, periodKey, typedMembers, type FamilyEntry } from "../lib/periodSetup";
import "./Files.css";
import "./PeriodSetup.css";

const batchDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const MEMBER_FIELDS = [
  { id: "name", label: "Member name", words: ["name", "member", "full name"], required: true },
  { id: "due", label: "Amount due", words: ["due", "amount", "fee", "owes", "subscription"], required: true },
  { id: "code", label: "Member code", words: ["code", "member id", "id", "number", "no"], required: false },
  { id: "household", label: "Household or group", words: ["household", "family", "group"], required: false },
] as const;
const TRANSFER_FIELDS = [
  { id: "date", label: "Date", words: ["date", "posted", "value date"], required: true },
  { id: "amount", label: "Amount received", words: ["credit", "amount", "paid in", "money in", "value"], required: true },
  { id: "reference", label: "Reference", words: ["reference", "ref", "description", "narrative", "details", "memo"], required: false },
  { id: "sender", label: "Sender name", words: ["sender", "payer", "from", "counterparty", "name"], required: false },
] as const;

function samples() {
  downloadCsv("sample-members.csv", [["Code", "Name", "Household", "Due"], ...demoMembers.map((m) => [m.code, m.name, m.household, money(m.due)])]);
  downloadCsv("sample-bank-export.csv", [["Date", "Amount", "Sender", "Reference"], ...demoTransfers.map((t) => [t.date, money(t.amount), t.sender, t.reference])]);
}

export function Upload({ org }: { org: FunctionReturnType<typeof api.orgs.get> | undefined }) {
  const session = useSession();
  const groups = useGroups(true);
  const group = groups?.find((g) => g._id === org?._id);
  if (session.loading || (session.signedIn && (org === undefined || groups === undefined))) {
    return <div className="workspace-frame"><p role="status">Loading your group…</p></div>;
  }
  if (!group) {
    return (
      <div className="workspace-frame">
        <h1 className="page-title">Group unavailable</h1>
        <p className="my-5 text-soft">
          {session.enabled ? "Only this group’s treasurer can start a dues period." : "Sign-in is unavailable in this build."}
        </p>
        {session.enabled && !session.signedIn
          ? <Button kind="primary" onClick={session.signIn}>Sign in</Button>
          : <Button onClick={() => go(session.signedIn ? "/groups" : "/")}>{session.signedIn ? "Your groups" : "Back home"}</Button>}
      </div>
    );
  }

  return <PeriodForm key={group._id} group={group} />;
}

/** Keep a failed replacement separate from the last file the treasurer reviewed. */
function useCsv(fields: typeof MEMBER_FIELDS | typeof TRANSFER_FIELDS) {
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
function cell(row: Record<string, string>, column: string) {
  return column ? row[column] ?? "" : "";
}

function parsedRows<T>(rows: T[], usable: (row: T) => boolean) {
  const skipped: number[] = [];
  const valid = rows.filter((row, i) => {
    if (usable(row)) return true;
    skipped.push(i + 1);
    return false;
  });
  return { valid, skipped };
}

type SetupGroup = NonNullable<FunctionReturnType<typeof api.orgs.mine>>[number];
const methods = { reuse: "Reuse member list", type: "Type names", paste: "Paste rows", csv: "Upload CSV" };
type Method = keyof typeof methods;

function PeriodForm({ group }: { group: SetupGroup }) {
  const { _id: orgId, name, batches } = group;
  const create = useMutation(api.batches.createFromUpload);
  const members = useCsv(MEMBER_FIELDS);
  const transfers = useCsv(TRANSFER_FIELDS);
  const [period, setPeriod] = useState(() => nextPeriod(batches.map((b) => b.period), new Date()));
  const [method, setMethod] = useState<Method>(batches.length ? "reuse" : "type");
  const [families, setFamilies] = useState<FamilyEntry[]>([{ names: "", dues: "", household: "" }]);
  const [paste, setPaste] = useState("");
  const pastedRows = useRef<HTMLTextAreaElement>(null);
  const [sourceBatchId, setSourceBatchId] = useState(batches[0]?._id);
  const [empty, setEmpty] = useState(true);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  const duplicate = batches.find((b) => periodKey(b.period) === periodKey(period));
  const periodCounts = new Map<string, number>();
  for (const b of batches) periodCounts.set(b.period, (periodCounts.get(b.period) ?? 0) + 1);
  const reuse = method === "reuse";
  const sourceBatch = batches.find((b) => b._id === sourceBatchId);
  const previous = useQuery(api.batches.memberList, reuse && sourceBatch ? { orgId, batchId: sourceBatchId } : "skip");
  const entry = useMemo(() => method === "paste" ? pastedMembers(paste) : typedMembers(families), [method, paste, families]);
  const memberRows = useMemo(() => {
    const fields = members.map;
    return parsedRows((members.table?.rows ?? []).map((r) => ({
      code: cell(r, fields.code), name: cell(r, fields.name), household: cell(r, fields.household), due: toMinor(cell(r, fields.due)),
    })), (m) => m.name.trim() !== "" && m.due > 0);
  }, [members.table, members.map]);
  const transferRows = useMemo(() => {
    const fields = transfers.map;
    const rows = transfers.table?.rows ?? [];
    const usDates = monthFirst(rows.map((r) => cell(r, fields.date)));
    return parsedRows(rows.map((r) => ({
      date: toIsoDate(cell(r, fields.date), usDates), amount: toMinor(cell(r, fields.amount)), sender: cell(r, fields.sender), reference: cell(r, fields.reference),
    })), (t) => t.amount > 0);
  }, [transfers.table, transfers.map]);

  const rows = method === "csv" ? memberRows.valid : entry.valid;
  const count = reuse ? previous?.count ?? 0 : rows.length;
  const due = reuse ? previous?.totalDue ?? 0 : rows.reduce((sum, m) => sum + m.due, 0);
  let guidance = "";
  if (!period.trim() || duplicate) {
    guidance = "Choose a distinct period name.";
  } else if (reuse && (!sourceBatch || !count)) {
    guidance = "Choose an available member list.";
  } else if (method === "csv" && (!count || count > 1500 || members.reading || members.error || members.missing.length)) {
    guidance = "Choose a member CSV and check the columns.";
  } else if (method === "type" && families.length === 1 && families[0].names.trim() && !families[0].dues && !entry.error) {
    guidance = "Enter the dues per person to see the total.";
  } else if (!count) {
    guidance = entry.error ? "Check the member list above." : "Add members and their dues to start.";
  } else if (!empty && (transfers.reading || transfers.error || transfers.missing.length || !transferRows.valid.length || transferRows.valid.length > 2500)) {
    guidance = "Choose a bank CSV and check the columns.";
  }

  const submit = async () => {
    if (guidance || working) return;
    setWorking(true);
    setError("");
    try {
      const source = reuse ? { sourceBatchId } : { members: rows };
      const batchId = await create({ orgId, name, period: tidy(period), ...source, startEmpty: empty, transfers: empty ? [] : transferRows.valid });
      if (location.pathname === `/new/${orgId}`) go(`/b/${batchId}`);
    } catch (e) {
      setError(e instanceof ConvexError && typeof e.data === "string" ? e.data : "Could not start this period. Your entries are still here. Check your connection and try again.");
      setWorking(false);
    }
  };

  return (
    <div className="workspace-frame">
      <header className="period-title">
        <div>
          <p className="mobile-group mb-2 text-sm font-medium text-soft" dir="auto">{name}</p>
          <h1 className="page-title">New dues period</h1>
        </div>
        <div className="period-name">
          <label className="text-sm font-medium">Period name
            <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="e.g. March 2027" maxLength={40}
              disabled={working} required aria-invalid={!period.trim() || !!duplicate} className="files-field mt-1.5 block w-full" />
          </label>
          {duplicate && <p role="status" className="mt-2 text-sm text-brick">This period already exists.{" "}
            <a className="font-medium text-action underline" href={`/b/${duplicate._id}/payment`} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); go(e.currentTarget.pathname); }}>Open it to record payments</a> or change the name.</p>}
        </div>
      </header>
      <div className="period-columns">
        <FileCard title="Member list" hint="Who owes dues for this period?" busy={reuse ? !!sourceBatch && previous === undefined : method === "csv" && members.reading}>
          <div className="period-methods" role="group" aria-label="Add members">
            {(Object.keys(methods) as Method[]).map((key) => (key !== "reuse" || batches.length > 0 || reuse) && (
              <Button key={key} size="sm" kind={method === key ? "primary" : "quiet"} aria-pressed={method === key} disabled={working}
                onClick={() => { setMethod(key); setError(""); }}>{methods[key]}</Button>
            ))}
          </div>
          {reuse ? (
            <>
              <label className="block text-sm font-medium">
                Copy members and dues from
                <select value={sourceBatchId} disabled={working || !batches.length} className="files-field mt-1.5 block w-full text-ellipsis"
                  onChange={(e) => setSourceBatchId(e.target.value as Id<"batches">)}>
                  {!sourceBatch && <option value={sourceBatchId} disabled>Unavailable period</option>}
                  {batches.map((batch) => (
                    <option key={batch._id} value={batch._id}>
                      {batch.period}{periodCounts.get(batch.period)! > 1 && ` · ${batchDate.format(batch._creationTime)}`}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-sm text-soft">Payments start fresh. The original period stays unchanged.</p>
              {!sourceBatch || previous === null ? (
                <p role="alert" className="mt-3 text-sm text-brick">Choose a different period or enter the members yourself.</p>
              ) : previous === undefined ? (
                <p role="status" className="mt-3 text-sm text-soft">Loading the member list…</p>
              ) : <Preview count={previous.count}><MemberRows rows={previous.preview} /></Preview>}
            </>
          ) : method === "csv" ? (
            <>
              <p className="mb-3 text-sm text-soft">Include a name and the amount due on each row. Households and codes are optional.</p>
              <Drop title="Member list" file={members} disabled={working} skipped={memberRows.skipped} limit={1500}>
                <MemberRows rows={memberRows.valid.slice(0, 10)} />
              </Drop>
            </>
          ) : (
            <>
              {method === "type" ? (
                <FamilyLists lists={families} change={setFamilies} disabled={working}
                  onRows={paste ? undefined : (text) => {
                    setPaste(text);
                    setMethod("paste");
                    requestAnimationFrame(() => pastedRows.current?.focus());
                  }} />
              ) : (
                <label className="block text-sm font-medium">
                  Paste from Excel or Google Sheets
                  <span className="mt-1 block font-normal text-soft">Copy columns for name, dues, household and code. The last two are optional. Include headings if the order differs.</span>
                  <textarea ref={pastedRows} className="files-field period-paste mt-3 block w-full" rows={5} spellCheck={false} disabled={working}
                    value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Paste member rows"
                    placeholder={"Name\tDues\tHousehold\nAda Okoro\t35\tOkoro\nSam Vale\t65\tVale"} />
                </label>
              )}
              {entry.error && <p className="mt-3 text-sm text-brick" role="status">{entry.error}</p>}
              {count > 0 && <Preview count={count} expanded={method === "paste"}><MemberRows rows={entry.valid.slice(0, 10)} /></Preview>}
            </>
          )}
        </FileCard>
        <div className="period-next">
          <FileCard title="Payments" bank busy={transfers.reading} hint="Record payments later or import them now.">
            <ButtonRow className="mb-3">
              <Button size="sm" kind={empty ? "primary" : "quiet"} aria-pressed={empty} disabled={working} onClick={() => setEmpty(true)}>No payments yet</Button>
              <Button size="sm" kind={empty ? "quiet" : "primary"} aria-pressed={!empty} disabled={working} onClick={() => setEmpty(false)}>Bank CSV</Button>
            </ButtonRow>
            {empty ? transfers.table && <p className="text-sm text-amber">The selected bank file will be left out.</p> : (
              <>
                <p className="mb-3 text-sm text-soft">Include dates, amounts received and any references. Remove account numbers first.</p>
                <Drop title="Bank export" file={transfers} disabled={working} skipped={transferRows.skipped} limit={2500}>
                  {transferRows.valid.slice(0, 10).map((t, i) => (
                    <li key={i}>
                      <span>{t.reference || "(blank reference)"}<span className="block text-sm text-soft">{[t.date || "No date", t.sender].filter(Boolean).join(" · ")}</span></span>
                      <span className="num">{money(t.amount)}</span>
                    </li>
                  ))}
                </Drop>
              </>
            )}
          </FileCard>
          <section className="period-receipt surface" aria-label="Period summary">
            <div role="status">
              <p className="kicker">{period.trim() || "Period summary"}</p>
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                <span>{plural(count, "member")}</span>
                <strong className="num text-xl">{money(due)} due</strong>
              </div>
              {!empty && <p className="mt-1 text-sm text-soft">{plural(transferRows.valid.length, "payment")} to match</p>}
            </div>
            <div className="perforation my-4" />
            <ButtonRow>
              <Button kind="primary" disabled={!!guidance || working} onClick={() => void submit()}>{working ? "Starting…" : "Start period"}</Button>
              <Button kind="ghost" disabled={working} onClick={() => go("/groups")}>Cancel</Button>
            </ButtonRow>
            {guidance && <p className="mt-2 text-sm text-soft">{guidance}</p>}
            {error && <p role="alert" className="mt-3 text-sm text-brick">{error}</p>}
          </section>
          {(method === "csv" || !empty) && <Button kind="link" size="sm" onClick={samples}>Download sample files</Button>}
        </div>
      </div>
    </div>
  );
}

function FamilyLists({ lists, change, disabled, onRows }: {
  lists: FamilyEntry[]; change: (lists: FamilyEntry[]) => void; disabled: boolean; onRows?: (text: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const more = () => {
    change([...lists, { names: "", household: "", dues: lists.at(-1)?.dues ?? "" }]);
    requestAnimationFrame(() => container.current?.lastElementChild?.querySelector("textarea")?.focus());
  };
  return (
    <>
      <div ref={container}>
        {lists.map((list, i) => {
          const update = (entry: Partial<FamilyEntry>) => change(lists.map((l, n) => i === n ? { ...l, ...entry } : l));
          const lines = list.names.split("\n");
          return (
            <fieldset key={i} className="period-family" disabled={disabled}>
              {lists.length > 1 && <legend className="sr-only">List {i + 1}</legend>}
              {lists.length > 1 && <div className="mb-2 flex flex-wrap items-center justify-between">
                <span className="kicker">List {i + 1}</span>
                <Button size="sm" kind="ghost" aria-label={`Remove list ${i + 1}`} onClick={() => change(lists.filter((_, n) => n !== i))}>Remove</Button>
              </div>}
              <label>Member names
                <span className="ml-2 font-normal text-soft">One per line</span>
                <textarea className="files-field" rows={Math.min(10, Math.max(lists.length === 1 ? 4 : 3, lines.length))}
                  aria-label="Member names" spellCheck={false}
                  onPaste={(e) => {
                    const text = e.clipboardData.getData("text/plain");
                    if (onRows && lists.length === 1 && !list.names && !list.dues && !list.household && text.includes("\t")) {
                      e.preventDefault();
                      onRows(text);
                    }
                  }}
                  value={list.names} onChange={(e) => update({ names: e.target.value })} placeholder={"Ada Okoro\nBen Okoro\nChidi Okoro"} />
              </label>
              <div className="period-fields">
                <label>Dues per person
                  <input className="files-field" inputMode="decimal" placeholder="35.00" value={list.dues} onChange={(e) => update({ dues: e.target.value })} />
                </label>
                <label>Household <span className="font-normal text-soft">(optional)</span>
                  <input className="files-field" maxLength={60} placeholder="e.g. Okoro" value={list.household} onChange={(e) => update({ household: e.target.value })} />
                </label>
              </div>
              {!list.household.trim() && lines.filter((s) => s.trim()).length > 1 && (
                <p className="mt-2 font-normal text-soft">If one payment might cover these people, give them a shared household name.</p>
              )}
            </fieldset>
          );
        })}
      </div>
      <Button className="mt-4" size="sm" disabled={disabled} onClick={more}>+ Another family or amount</Button>
    </>
  );
}

function FileCard({ title, hint, bank = false, busy, children }: {
  title: string; hint: string; bank?: boolean; busy: boolean; children: ReactNode;
}) {
  return (
    <section className="surface files-sheet @container/file" aria-busy={busy}>
      <header className="mb-4 flex items-start gap-4">
        <svg className={`w-12 shrink-0 @max-[14rem]/file:hidden ${bank ? "text-cobalt" : "text-night"}`} viewBox="0 0 48 58" fill="currentColor" aria-hidden="true">
          <path d="M3 1h29l13 13v43H3z" />
          <path d="M32 1v13h13" fill="var(--color-ice)" />
          {[8, 19, 30, 41, 52].map((cy) => <circle key={cy} cx="7" cy={cy} r="1.5" fill="white" />)}
          <text x="14" y="27" fill="white" fontFamily="var(--font-mono)" fontWeight="500" fontSize="14">{bank ? "02" : "01"}</text>
          <path d="M14 35h24M14 41h24M14 47h16" stroke="white" strokeWidth="1.5" />
        </svg>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 text-sm text-soft">{hint}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

function MemberRows({ rows }: { rows: NonNullable<FunctionReturnType<typeof api.batches.memberList>>["preview"] }) {
  return rows.map((m, i) => (
    <li key={i}>
      <span>{m.name}<span className="block text-sm text-soft">{[m.code, m.household].filter(Boolean).join(" · ")}</span></span>
      <span className="num">{money(m.due)}</span>
    </li>
  ));
}

function Preview({ count, bank, expanded = true, children }: { count: number; bank?: boolean; expanded?: boolean; children: ReactNode }) {
  return (
    <details className="files-preview mt-1" open={expanded}>
      <summary>Preview {count > 10 ? "the first 10 rows" : plural(count, "row")}</summary>
      {bank && <p className="mb-1 text-xs text-soft">Dates are read day first unless the file shows month first.</p>}
      <ul>{children}</ul>
    </details>
  );
}

function Drop({ title, file, disabled, skipped, limit, children }: {
  title: string; file: ReturnType<typeof useCsv>; disabled: boolean; skipped: number[]; limit: number; children: ReactNode;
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
          {!missing.length && usable > 0 && <Preview count={usable} bank={bank}>{children}</Preview>}
        </>
      )}
    </>
  );
}
