import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useRef, useState, type ReactNode } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { amountInCents, newMembers, sameBankRow, validDate } from "../../../shared/periodChanges";
import { money, plural, shortDate } from "../../lib/format";
import { Button, ButtonRow } from "../ui";
import { useBoard } from "./context";
import "./BatchUpdates.css";

type Kind = "payment" | "members";
type Changes = { version: number; close: () => void; saved: (message: string) => void };

function show(dialog: HTMLDialogElement | null) {
  dialog?.showModal();
  return () => dialog?.close();
}

export function BatchUpdates({ saved }: Pick<Changes, "saved">) {
  const { busy, data: { batch } } = useBoard();
  const [form, setForm] = useState<{ kind: Kind; version: number }>();
  const open = (kind: Kind) => setForm({ kind, version: batch.version });
  const close = () => setForm(undefined);
  const finish = (message: string) => { close(); saved(message); };
  const payment = form?.kind === "payment";
  return (
    <>
      <Button kind="primary" size="sm" disabled={busy} aria-haspopup="dialog" onClick={() => open("payment")}>Add payment</Button>
      <Button size="sm" disabled={busy} aria-haspopup="dialog" onClick={() => open("members")}>Add members</Button>
      {form && (
        <dialog className="batch-update" ref={show} aria-labelledby="edit-period" onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="kicker">{batch.period} · {batch.name}</p>
            <Button size="sm" kind="ghost" disabled={busy} onClick={close}>Close</Button>
          </div>
          <h2 id="edit-period" className="text-2xl font-semibold tracking-tight">{payment ? "Add a payment" : "Add members"}</h2>
          {payment ? <Payment version={form.version} close={close} saved={finish} />
            : <Family version={form.version} close={close} saved={finish} />}
        </dialog>
      )}
    </>
  );
}

function Form({ children, summary, label, save, disabled, close, version, saved }: Changes & {
  children: ReactNode; summary: ReactNode; label: string; save: () => Promise<string>; disabled: boolean;
}) {
  const { data, busy, withWrite } = useBoard();
  const [error, setError] = useState("");
  const changed = data.batch.version !== version;
  return (
    <form onInput={() => setError("")} onSubmit={(event) => {
      event.preventDefault();
      if (busy || disabled || changed) return;
      void withWrite(async () => {
        try { saved(await save()); }
        catch (e) {
          setError(e instanceof ConvexError && typeof e.data === "string" ? e.data
            : "Could not verify this update. Check the latest entries before trying again.");
        }
      });
    }}>
      <fieldset disabled={busy} className="min-w-0">
        {children}
        <div className="update-summary" aria-live="polite">
          {summary}
          <p className="mt-1 text-xs text-soft">We’ll recheck this period. Earlier reports stay as saved.</p>
        </div>
        {(changed || error) && <p role="alert" className="my-3 text-brick">{changed ? "This batch changed. Close this form and check the latest entries first." : error}</p>}
        <ButtonRow className="mt-4">
          <Button kind="primary" type="submit" disabled={changed || disabled || busy}>{busy ? "Saving…" : label}</Button>
          <Button type="button" kind="ghost" onClick={close}>Cancel</Button>
        </ButtonRow>
      </fieldset>
    </form>
  );
}

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function Payment(props: Changes) {
  const { data: { batch, members, transfers }, member, statement: { balances } } = useBoard();
  const add = useMutation(api.batches.addPayment);
  const [date, setDate] = useState(today);
  const [input, setInput] = useState("");
  const [sender, setSender] = useState("");
  const [reference, setReference] = useState("");
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState<Id<"members">[]>([]);
  const [distinct, setDistinct] = useState("");
  const [confirmed, setConfirmed] = useState("");
  const amount = amountInCents(input);
  const row = { date, amount, sender, reference };
  const duplicate = transfers.some((t) => sameBankRow(t, row));
  const signature = JSON.stringify(row);
  const selected = ids.map((id) => member.get(id)!);
  const match = query.toLowerCase().trim();
  const available = members.filter((m) => !ids.includes(m._id) &&
    (!match || `${m.name} ${m.code} ${m.household}`.toLowerCase().includes(match)));
  const due = selected.reduce((sum, m) => sum + (balances.get(m._id) ?? m.due), 0);
  const partial = selected.find((m) => m.mark?.label === "partPaid");
  const prior = partial && transfers.find((t) => t._id === partial.mark?.paidBy && t.mark?.evidence !== "answer");
  const warning = !input || !amount ? "" :
    partial && (!balances.has(partial._id) || ids.length > 1) ? "Record instalments for one member at a time. Clarify any earlier split in Transfers first." :
    ids.length > 1 && amount !== due ? "The payment must cover the selected members’ full balances." :
    ids.length && amount > due ? "The payment exceeds the selected balance. Check the amount or who it covers." : "";
  return (
    <Form {...props} label={ids.length ? "Confirm payment" : "Add and check payment"}
      disabled={!amount || !validDate(date) || !!warning || (duplicate && signature !== distinct) || (!!prior && prior._id !== confirmed)}
      save={async () => {
        await add({ batchId: batch._id, version: props.version, ...row, memberIds: ids, distinctPayment: duplicate && signature === distinct, confirmPrior: prior?._id });
        return `${money(amount)} added to ${batch.period}. ${ids.length ? "Check the updated balances in Members." : "Review the matches below."}`;
      }}
      summary={<>
        {input && !amount ? <p className="text-brick">Enter a positive amount with up to two decimal places.</p>
          : ids.length ? <p><strong>{plural(ids.length, "member")} · {money(due)} due</strong>{amount > 0 && amount <= due && ` · ${money(due - amount)} left`}</p>
          : <p>We’ll match the payment against this member list.</p>}
        {warning && <p className="text-brick">{warning}</p>}
      </>}>
      <p className="mt-1 text-soft">Enter the date and amount from the bank. A late payment can still count toward {batch.period}.</p>
      <div className="update-fields">
        <label>Payment date<input required type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Amount received<input autoFocus required inputMode="decimal" placeholder="0.00" value={input} onChange={(e) => setInput(e.target.value)} /></label>
        <label>Bank reference <span>(optional)</span><input maxLength={140} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
        <label>Sender <span>(optional)</span><input maxLength={80} value={sender} onChange={(e) => setSender(e.target.value)} /></label>
      </div>
      {duplicate && <label className="update-check">
        <input type="checkbox" checked={distinct === signature} onChange={(e) => setDistinct(e.target.checked ? signature : "")} />
        An identical payment is already here. I checked the statement and this is a separate transfer.
      </label>}
      <div className="mt-5 border-t border-rule pt-4">
        <label className="update-label">Whose dues does this cover? <span>(optional)</span>
          <input type="search" placeholder="Search by name, code or family" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <p className="mt-1 text-xs text-soft">Select only people the payer confirmed. Leave blank if unsure.</p>
        {!!ids.length && <div className="mt-2 flex flex-wrap gap-1">
          {selected.map((m) => <Button type="button" size="sm" key={m._id} aria-label={`Remove ${m.name}`}
            onClick={() => setIds(ids.filter((id) => id !== m._id))}>{m.name} ×</Button>)}
        </div>}
        {match && <div className="update-list" aria-label="Matching members">
          {available.slice(0, 50).map((m) => {
            const balance = balances.get(m._id);
            return <button key={m._id} type="button" disabled={balance === 0} onClick={() => setIds([...ids, m._id])}>
              <span>{m.name}<small>{m.code}{m.household && ` · ${m.household}`}</small></span>
              <span className="num">{balance === 0 ? "Paid" : balance === undefined ? "Review" : money(balance)}</span>
            </button>;
          })}
          {!available.length && <p className="py-2 text-soft">No other members match this search.</p>}
          {available.length > 50 && <p className="py-2 text-soft">Showing 50 matches. Type more to narrow the list.</p>}
        </div>}
      </div>
      {prior && <label className="update-check">
        <input type="checkbox" checked={confirmed === prior._id} onChange={(e) => setConfirmed(e.target.checked ? prior._id : "")} />
        I confirm the earlier {money(prior.amount)} payment on {shortDate(prior.date)} also covers {partial?.name}.
      </label>}
    </Form>
  );
}

const empty = (due = "") => ({ name: "", code: "", due });
function Family(props: Changes) {
  const { data: { batch, members } } = useBoard();
  const add = useMutation(api.batches.addMembers);
  const [household, setHousehold] = useState("");
  const [rows, setRows] = useState([empty()]);
  const list = useRef<HTMLDivElement>(null);
  const update = (i: number, field: keyof typeof rows[number], value: string) =>
    setRows(rows.map((r, index) => index === i ? { ...r, [field]: value } : r));
  const added = rows.map((m) => ({ ...m, due: amountInCents(m.due) }));
  const preview = newMembers(members, household, added);
  const cost = added.reduce((sum, m) => sum + m.due, 0);
  const append = () => {
    setRows([...rows, empty(rows.at(-1)?.due)]);
    requestAnimationFrame(() => list.current?.lastElementChild?.querySelector("input")?.focus());
  };
  return (
    <Form {...props} label={`Add ${plural(rows.length, "member")}`} disabled={!preview.members} save={async () => {
      const count = await add({ batchId: batch._id, version: props.version, household, members: added });
      return `${plural(count, "member")} added to ${batch.period}. Check the updated member list.`;
    }} summary={preview.error ? <p>{preview.error}</p>
      : <p><strong>{plural(added.length, "new member")}</strong> · {money(cost)} more due this period</p>}>
      <p className="mt-1 text-soft">Use the amount each person owes for this period. Reuse this list next time to carry the new members forward.</p>
      <label className="update-label mt-5">Household <span>{rows.length === 1 ? "(optional)" : "(required for a family)"}</span>
        <input list="households" maxLength={60} required={rows.length > 1} value={household} placeholder="New or existing family"
          onChange={(e) => setHousehold(e.target.value)} />
      </label>
      <datalist id="households">{[...new Set(members.map((m) => m.household).filter(Boolean))].map((h) => <option key={h} value={h} />)}</datalist>
      <div ref={list}>
        {rows.map((m, i) => (
          <div className="update-person" key={i}>
            <label>Member {i + 1}<input required maxLength={80} value={m.name} onChange={(e) => update(i, "name", e.target.value)} placeholder="Full name" /></label>
            <label>Code<input aria-label={`Code for member ${i + 1}`} maxLength={24} value={m.code} onChange={(e) => update(i, "code", e.target.value)} placeholder={preview.members?.[i]?.code ?? "Auto"} /></label>
            <label>Dues<input aria-label={`Dues for member ${i + 1}`} inputMode="decimal" required value={m.due} onChange={(e) => update(i, "due", e.target.value)} placeholder="0.00" /></label>
            {rows.length > 1 && <Button type="button" kind="ghost" aria-label={`Remove member ${i + 1}`} onClick={() => setRows(rows.filter((_, index) => index !== i))}>×</Button>}
          </div>
        ))}
      </div>
      <p className="my-2 text-xs text-soft">Leave a code blank to assign one automatically.</p>
      <Button type="button" size="sm" disabled={rows.length + members.length >= 1500} onClick={append}>+ Add another member</Button>
    </Form>
  );
}
