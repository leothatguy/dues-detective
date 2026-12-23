import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { demoMembers, demoTransfers } from "../../shared/demoBatch";
import { Button, Card } from "../components/ui";
import { guess, monthFirst, readCsv, type Table, toIsoDate, toMinor } from "../lib/csv";
import { downloadCsv, money } from "../lib/format";
import { useSession } from "../lib/useSession";
import { go } from "../lib/router";

const MEMBER_FIELDS = [
  { id: "name", label: "Member name", words: ["name", "member", "full name"], required: true },
  { id: "due", label: "Amount due", words: ["due", "amount", "fee", "owes", "subscription"], required: true },
  { id: "code", label: "Member code", words: ["code", "member id", "id", "number", "no"], required: false },
  { id: "household", label: "Household or group", words: ["household", "family", "group"], required: false },
] as const;
const TRANSFER_FIELDS = [
  { id: "date", label: "Date", words: ["date", "posted", "value date"], required: true },
  { id: "amount", label: "Amount received", words: ["credit", "amount", "paid in", "money in", "value"], required: true },
  { id: "reference", label: "Reference", words: ["reference", "ref", "description", "narrative", "details", "memo"], required: true },
  { id: "sender", label: "Sender name", words: ["sender", "payer", "from", "counterparty", "name"], required: false },
] as const;

type Mapping = Record<string, string>;
const autoMap = (table: Table, fields: readonly { id: string; words: readonly string[] }[]): Mapping =>
  Object.fromEntries(fields.map((f) => [f.id, guess(table.headers, [...f.words])]));

/** Two CSV files, a column mapping the treasurer can correct, and a preview before anything is stored. */
export function Upload({ orgId }: { orgId: Id<"orgs"> }) {
  const org = useQuery(api.orgs.get, { orgId });
  const session = useSession();
  const create = useMutation(api.batches.createFromUpload);
  const [members, setMembers] = useState<Table | null>(null);
  const [transfers, setTransfers] = useState<Table | null>(null);
  const [mMap, setMMap] = useState<Mapping>({});
  const [tMap, setTMap] = useState<Mapping>({});
  const [period, setPeriod] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  const load = async (file: File | undefined, kind: "members" | "transfers") => {
    if (!file) return;
    setError("");
    try {
      const table = await readCsv(file);
      if (kind === "members") { setMembers(table); setMMap(autoMap(table, MEMBER_FIELDS)); }
      else { setTransfers(table); setTMap(autoMap(table, TRANSFER_FIELDS)); }
    } catch (e) { setError(e instanceof Error ? e.message : "That file could not be read."); }
  };

  const memberRows = (members?.rows ?? []).map((r) => ({
    code: r[mMap.code] ?? "", name: r[mMap.name] ?? "", household: r[mMap.household] ?? "", due: toMinor(r[mMap.due]),
  })).filter((m) => m.name.trim() && m.due > 0);
  const usDates = monthFirst((transfers?.rows ?? []).map((r) => r[tMap.date]));
  const transferRows = (transfers?.rows ?? []).map((r) => ({
    date: toIsoDate(r[tMap.date], usDates), amount: toMinor(r[tMap.amount]), sender: r[tMap.sender] ?? "", reference: r[tMap.reference] ?? "",
  })).filter((t) => t.amount > 0);
  const ready = memberRows.length > 0 && transferRows.length > 0 && mMap.name && mMap.due && tMap.amount && tMap.date;

  const submit = async () => {
    setWorking(true); setError("");
    try {
      const batchId = await create({ orgId, name: org?.name ?? "", period: period.trim() || "This period", members: memberRows, transfers: transferRows });
      go(`/b/${batchId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^.*ConvexError: /s, "").split("\n")[0] : "The batch could not be created.");
      setWorking(false);
    }
  };

  const samples = () => {
    downloadCsv("sample-members.csv", [["Code", "Name", "Household", "Due"], ...demoMembers.map((m) => [m.code, m.name, m.household, money(m.due)])]);
    downloadCsv("sample-bank-export.csv", [["Date", "Amount", "Sender", "Reference"], ...demoTransfers.map((t) => [t.date, money(t.amount), t.sender, t.reference])]);
  };

  if (org === undefined || (org === null && session.loading)) return <p className="px-6 py-28 text-center text-soft">Loading…</p>;
  if (org === null) return <p className="px-6 py-28 text-center text-soft">Sign in as this group's treasurer to add a batch.</p>;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{org.name}</p>
      <h1 className="mt-1 font-display text-4xl">New batch</h1>
      <p className="mt-2 max-w-2xl text-soft">
        Two CSV files for one period. Remove bank account numbers first: only the date, amount, sender and reference are used.{" "}
        <button className="font-medium text-pine underline underline-offset-2" onClick={samples}>Download sample files</button>
      </p>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <Drop title="1. Member list" hint="One row per member, with what they owe this period." table={members} onFile={(f) => void load(f, "members")}
          fields={MEMBER_FIELDS} map={mMap} setMap={setMMap} />
        <Drop title="2. Bank export" hint="One row per payment received. Rows with no money coming in are skipped." table={transfers} onFile={(f) => void load(f, "transfers")}
          fields={TRANSFER_FIELDS} map={tMap} setMap={setTMap} />
      </div>

      {(memberRows.length > 0 || transferRows.length > 0) && (
        <Card className="mt-5 p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-faint">Preview: first ten rows as they will be read</h2>
          <div className="mt-3 grid gap-6 md:grid-cols-2">
            <ul className="space-y-1 text-sm">
              {memberRows.slice(0, 10).map((m, i) => (
                <li key={i} className="flex justify-between gap-3"><span className="truncate">{m.name} <span className="text-faint">{m.household}</span></span><span className="num">{money(m.due)}</span></li>
              ))}
              {members && <li className="pt-1 text-xs text-faint">{memberRows.length} of {members.rows.length} rows usable</li>}
            </ul>
            <ul className="space-y-1 text-sm">
              {transferRows.slice(0, 10).map((t, i) => (
                <li key={i} className="flex justify-between gap-3"><span className="num truncate">{t.date} {t.reference || "(blank)"}</span><span className="num">{money(t.amount)}</span></li>
              ))}
              {transfers && <li className="pt-1 text-xs text-faint">{transferRows.length} of {transfers.rows.length} rows usable</li>}
            </ul>
          </div>
        </Card>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Period, for example March 2027" maxLength={40}
          className="min-w-64 rounded-lg border border-rule-strong bg-sheet px-3 py-2 text-sm outline-none focus:border-pine" />
        <Button kind="primary" disabled={!ready || working} onClick={() => void submit()}>{working ? "Matching…" : "Create batch"}</Button>
        <Button kind="ghost" onClick={() => go("/groups")}>Cancel</Button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-brick">{error}</p>}
    </div>
  );
}

function Drop({ title, hint, table, onFile, fields, map, setMap }: {
  title: string; hint: string; table: Table | null; onFile: (file: File | undefined) => void;
  fields: readonly { id: string; label: string; required: boolean }[]; map: Mapping; setMap: (m: Mapping) => void;
}) {
  return (
    <Card className="p-5">
      <h2 className="font-display text-xl">{title}</h2>
      <p className="mt-1 text-xs leading-5 text-soft">{hint}</p>
      <label
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}
        className="mt-3 flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-rule-strong bg-paper px-4 py-6 text-center text-sm text-soft hover:border-pine"
      >
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        {table ? <span className="font-medium text-ink">{table.name}</span> : <span>Drop a CSV file here, or click to choose</span>}
        {table && <span className="mt-1 text-xs">{table.rows.length} rows · click to replace</span>}
      </label>
      {table && (
        <div className="mt-4 space-y-2">
          {fields.map((f) => (
            <label key={f.id} className="flex items-center justify-between gap-3 text-sm">
              <span>{f.label}{!f.required && <span className="text-faint"> (optional)</span>}</span>
              <select value={map[f.id] ?? ""} onChange={(e) => setMap({ ...map, [f.id]: e.target.value })}
                className={`w-44 rounded-lg border bg-sheet px-2 py-1.5 text-sm ${f.required && !map[f.id] ? "border-brick" : "border-rule-strong"}`}>
                <option value="">Not in this file</option>
                {table.headers.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
    </Card>
  );
}
