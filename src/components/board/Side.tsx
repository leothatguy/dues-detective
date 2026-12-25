import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { amountInCents } from "../../../shared/periodChanges";
import { money, plural } from "../../lib/format";
import { Button, ButtonRow } from "../ui";
import { Switch } from "./Controls";
import { type BoardData, useBoard } from "./context";

export function Side() {
  const { data } = useBoard();
  return (
    <aside aria-label="Checks and matching rules" className="min-w-0 divide-y divide-rule text-sm [overflow-wrap:anywhere]">
      {data.transfers.length > 0 && <Check />}
      <details className="py-1">
        <summary className="min-h-11 py-3 font-medium hover:text-action">Matching settings</summary>
        <Assumptions key={data.batch._id} />
      </details>
      <details className="group py-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-medium hover:text-action">
          How matches work
          <svg className="shrink-0 group-open:rotate-180" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="m4 7 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>
        <ul className="list-disc space-y-2 pb-4 pl-4 text-[0.8125rem] leading-relaxed text-soft marker:text-cobalt">
          <li>Each person’s dues count once per period. Confirm each instalment for that person to combine payments.</li>
          <li>One payment can cover several members of one household.</li>
          <li>The reference helps identify members. A sender might be paying for someone else.</li>
          <li>Members are marked paid only when every valid match agrees.</li>
        </ul>
      </details>
    </aside>
  );
}

function Assumptions() {
  const { data: { batch }, token, busy, withWrite } = useBoard();
  const set = useMutation(api.batches.setAssumptions);
  const heading = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState<{ version: number; values: typeof batch.assumptions }>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  // The typed text, kept apart so a half-typed amount is never saved.
  const [typed, setTyped] = useState<string>();
  const stale = draft && draft.version !== batch.version;
  const values = draft && !stale ? draft.values : batch.assumptions;
  const disabled = busy || saving;
  const allowed = batch.assumptions.tolerance ? money(batch.assumptions.tolerance) : "";
  const invalid = typed !== undefined && !stale && !/^\s*(0+([.,]0{1,2})?)?\s*$/.test(typed) && !amountInCents(typed);

  const change = (patch: Partial<typeof values>) => {
    const next = { ...values, ...patch };
    const unchanged = next.everyTransferIsDues === batch.assumptions.everyTransferIsDues
      && next.paidInFull === batch.assumptions.paidInFull
      && (next.tolerance ?? 0) === (batch.assumptions.tolerance ?? 0);
    setDraft(unchanged ? undefined : { version: batch.version, values: next });
    setFailed(false);
    setMessage("");
  };

  const reset = (text: string) => {
    setDraft(undefined);
    setTyped(undefined);
    setFailed(false);
    setMessage(text);
    if (document.activeElement === document.body || heading.current?.parentElement?.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true });
    }
  };

  const save = async () => {
    if (!draft || stale || disabled || invalid) return;
    setSaving(true);
    setFailed(false);
    try {
      await set({ batchId: batch._id, demoToken: token, assumptions: draft.values });
      reset("Settings saved. Balances updated.");
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="py-5">
      <h3 ref={heading} tabIndex={-1} className="mb-4 text-base font-semibold tracking-tight">Which payments should count?</h3>
      <div className="space-y-4">
        <Switch
          on={values.everyTransferIsDues} disabled={disabled} onChange={(v) => change({ everyTransferIsDues: v })}
          label="Every transfer is a dues payment"
          help="Turn off if this account also receives other money. Transfers with no usable reference can then stay unmatched."
        />
        <Switch
          on={values.paidInFull} disabled={disabled} onChange={(v) => change({ paidInFull: v })}
          label="Amounts are paid in full"
          help="Turn off to allow part payments. Smaller amounts may fit more members."
        />
        <label className="block pl-12">
          <span className="block text-sm font-medium leading-6">Allow a small difference</span>
          <span className="mt-1 block text-[13px] leading-5 text-soft">
            For bank fees or rounding. A payment this close to the dues counts as paid in full when nothing fits exactly.
          </span>
          <input inputMode="decimal" placeholder="0.00" disabled={disabled} aria-invalid={invalid}
            className="num mt-2 block min-h-11 w-28 rounded-[.625rem] border border-rule-strong bg-sheet px-3 py-2 text-base disabled:opacity-60 aria-invalid:border-brick"
            value={stale ? allowed : typed ?? allowed}
            onChange={(e) => {
              setTyped(e.target.value);
              change({ tolerance: amountInCents(e.target.value) || undefined });
            }} />
          {invalid && <span className="mt-1 block text-[13px] text-brick">Enter an amount such as 0.50.</span>}
        </label>
      </div>
      {draft && (!stale || saving) && (
        <div className="mt-4 border-l-2 border-cobalt pl-3">
          <p className="text-[0.8125rem] leading-relaxed text-soft" role="status">
            Applying these changes will recheck the whole period. Existing answers stay on file.
          </p>
          <ButtonRow className="mt-3">
            <Button size="sm" kind="primary" disabled={disabled || invalid} onClick={() => void withWrite(save)}>
              {saving ? "Applying…" : "Apply changes"}
            </Button>
            <Button size="sm" disabled={saving} onClick={() => reset("Changes cancelled.")}>Cancel</Button>
          </ButtonRow>
          {failed && <p role="alert" className="mt-2 text-sm text-brick">Could not save these changes. Review your settings and try again.</p>}
        </div>
      )}
      <p role="status" className="text-[0.8125rem] text-soft not-empty:mt-3">
        {stale && !saving ? "This period changed. Review the current settings before editing again." : message}
      </p>
    </section>
  );
}

function verification(data: BoardData) {
  const { batch, run } = data;
  // A prior run can still be the newest one returned by the board query.
  const current = run?.batchVersion === batch.version ? run : null;
  if (batch.solvedVersion !== batch.version) {
    return { title: "Checking payments…", body: "The labels are updating.", tone: "text-action" };
  }
  switch (current?.status) {
    case "agreed":
      return {
        title: "Independent check passed",
        compact: current.checks === undefined ? "Both checks agree" : `Agreed · ${plural(current.checks, "check")}`,
        body: "A second check in Daytona reached the same result.",
        detail: current.checks !== undefined && current.ms !== undefined
          ? `${plural(current.checks, "check")} · ${(current.ms / 1000).toFixed(1)} s` : undefined,
        tone: "text-pine",
      };
    case "disagreed":
      return {
        title: "The two checks disagree",
        body: "Treat the affected labels as unclear. Check the transfers before sending reminders or sharing a report.",
        tone: "text-brick",
      };
    case "running":
      return {
        title: "Double-checking payments…",
        compact: "Checking payments…",
        body: "An independent check is running. You can keep working.",
        tone: "text-action",
      };
    case "failed":
      return {
        title: "Independent check unavailable",
        compact: "Second check unavailable",
        body: "Only the built-in check is available for this version.",
        tone: "text-amber",
      };
    default:
      return {
        title: "Payments checked together",
        body: current?.status === "skipped" && current.detail
          ? current.detail
          : "We checked the amounts and names against the member list.",
        tone: "text-ink",
      };
  }
}

/** The same version and status rules apply when the sidebar is collapsed. */
export function CompactCheck() {
  const { data } = useBoard();
  const check = verification(data);
  if (!check.compact) return null;
  return <span className={`block text-xs font-medium ${check.tone}`}>{check.compact}</span>;
}

function Check() {
  const { data } = useBoard();
  const check = verification(data);
  const { ledgers, version, complete } = data.batch;
  const incomplete = !complete && (data.members.some((m) => !m.mark?.checked) || data.transfers.some((t) => !t.mark?.checked));

  return (
    <section aria-label="Verification" className="pb-5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="kicker">Verification</span>
        <span className="num text-xs text-soft">v{version}</span>
      </div>
      <div role="status">
        <h3 className={`text-base leading-snug font-semibold tracking-tight ${check.tone}`}>{check.title}</h3>
        <p className="mt-1 text-[0.8125rem] leading-relaxed text-soft">{check.body}</p>
        {check.detail && <p className="num mt-2 text-xs text-soft">{check.detail}</p>}
        {incomplete && (
          <p className="mt-2 text-[0.8125rem] text-amber">Some groups are too large to check in full. Treat their unresolved payments as uncertain.</p>
        )}
      </div>
      {ledgers !== undefined && ledgers > 1 && (
        <p className="mt-3 text-[0.8125rem] leading-relaxed text-soft">
          One set of linked transfers can balance in <strong className="font-medium text-ink">{ledgers} ways</strong>.
        </p>
      )}
    </section>
  );
}
