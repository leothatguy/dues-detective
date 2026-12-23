import { useEffect, useRef, useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { listNames, money, plural, shortDate } from "../../lib/format";
import { choiceKey } from "./review";
import { MEMBER, STATUS } from "../../lib/labels";
import { Button, Mark } from "../ui";
import { useBoard, who, type BoardContext, type TransferRow } from "./context";
import { MemberPicker } from "./MemberPicker";

type MemberId = Id<"members">;
type Choice = NonNullable<BoardContext["data"]["batch"]["question"]>["options"][number];

function reliable({ batch, run }: BoardContext["data"]) {
  return batch.question?.exact && !(run?.batchVersion === batch.version && run.status === "disagreed");
}

/** Other households may differ in the two ledgers for unrelated reasons. */
function example(ctx: BoardContext, transfer: TransferRow, choice: Choice) {
  const label = transfer.mark;
  if (!label?.checked || label.group == null || !reliable(ctx.data)) return;
  const side = (["ledgerA", "ledgerB"] as const).find((key) => {
    const index = label[key];
    const match = index != null && label.options[index];
    return match && choiceKey(match) === choiceKey(choice);
  });
  if (!side) return;
  const ids = new Set<MemberId>();
  for (const { mark } of ctx.data.transfers) {
    if (!mark || mark.group !== label.group) continue;
    for (const i of [mark.ledgerA, mark.ledgerB]) {
      if (i != null) mark.options[i]?.memberIds.forEach((id) => ids.add(id));
    }
  }
  const changed = ctx.data.members.filter((m) => ids.has(m._id) && m.mark?.checked && m.mark.ledgerA !== m.mark.ledgerB);
  return { side, changed };
}

function Preview({ transfer, choice }: { transfer: TransferRow; choice: Choice }) {
  const ctx = useBoard();
  const reading = example(ctx, transfer, choice);
  const exact = reliable(ctx.data);
  return (
    <div className="match-preview" aria-live="polite">
      <p className="kicker">Preview only</p>
      <p className="mt-1.5 font-semibold">{who(ctx, choice.memberIds, choice.part)}</p>
      {reading?.changed.length ? (
        <>
          <p className="mt-2 text-sm text-soft">After counting the other transfers in {reading.side === "ledgerA" ? "Ledger A" : "Ledger B"}</p>
          <ul className="mt-2 divide-y divide-cobalt/15">
            {reading.changed.map((m) => {
              const status = m.mark![reading.side];
              return (
                <li key={m._id} className="flex flex-wrap justify-between gap-2 py-1.5 text-sm">
                  <span>{m.name}</span>
                  <strong className={status === "paid" ? "text-pine" : "text-brick"}>{STATUS[status]}</strong>
                </li>
              );
            })}
          </ul>
        </>
      ) : exact && choice.settles > 0 && <p className="mt-1 text-sm">This match would settle the status of {plural(choice.settles, "member")}.</p>}
      <p className="mt-2 text-sm text-soft">Check with the payer or your records before confirming.</p>
    </div>
  );
}

/** The parent keys this view to the current version so a live change drops an old selection. */
export function Question({ options, compare }: { options: Choice[]; compare: () => void }) {
  const ctx = useBoard();
  const { data, busy } = ctx;
  const [selection, setSelection] = useState<number | "manual" | "notDues" | null>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selection !== null) {
      confirmation.current?.scrollIntoView({ block: "nearest" });
    } else if (trigger.current) {
      (trigger.current.isConnected ? trigger.current : picker.current)?.focus();
      trigger.current = null;
    }
  }, [selection]);
  const preview = (button: HTMLButtonElement, choice: typeof selection) => {
    trigger.current = button;
    setSelection(choice);
  };
  const q = data.batch.question;
  const t = q && ctx.transfer.get(q.transferId);
  if (!q || !t) return null;
  const exact = reliable(data);
  const selected = typeof selection === "number" ? options[selection] : null;
  const confirm = (ids: MemberId[]) => void ctx.answer(t._id, "confirm", ids);
  const canCompare = t.mark?.ledgerA != null && t.mark.ledgerB != null && t.mark.ledgerA !== t.mark.ledgerB;
  return (
    <section className="question-slip" aria-labelledby="next-question">
      <div className="bank-stub">
        <Mark />
        <div className="min-w-0">
          <div className="stub-caption">Bank reference</div>
          <div className="stub-reference">{t.reference || "No reference"}</div>
        </div>
        <div className="stub-total">
          <div className="stub-caption">{shortDate(t.date) || "No date"}</div>
          <div className="num">{money(t.amount)}</div>
        </div>
      </div>
      <div className="question-body">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="kicker">Next question</p>
          {t.sender && <span className="text-[13px] text-soft">Sender · {t.sender}</span>}
        </div>
        <h2 id="next-question">Whose dues does this cover?</h2>
        <p className="question-hint">
          {exact
            ? q.settlesAtLeast > 0
              ? `Preview a match to see how it affects at least ${plural(q.settlesAtLeast, "member")}.`
              : "Choose a match to preview it before saving."
            : "These matches are uncertain. Verify them against your records."}
        </p>
        <div className="match-options" role="group" aria-label="Possible matches">
          {options.map((option, i) => {
            const members = option.memberIds.map((id) => ctx.member.get(id));
            const household = members[0]?.household;
            const shared = household && members.every((m) => m?.household === household);
            return (
              <button key={choiceKey(option)} aria-pressed={selection === i} disabled={busy}
                onClick={(event) => preview(event.currentTarget, i)}>
                <span className="choice-name">{shared ? household : who(ctx, option.memberIds)}</span>
                {shared && <span className="mt-1 block text-sm text-soft">{who(ctx, option.memberIds)}</span>}
                <span className="num mt-3 block text-sm">
                  {option.part ? "Part payment" : members.every(Boolean) && members.map((m) => money(m!.due)).join(" + ")}
                </span>
              </button>
            );
          })}
        </div>
        {options.length >= 24 && <p className="mt-2 text-sm text-soft">Showing up to 24 matches. Use Someone else to search the full list.</p>}
        {selection === "manual" ? (
          <MemberPicker onCancel={() => setSelection(null)} onPick={confirm} amount={t.amount} />
        ) : (
          <>
            {selected && <Preview choice={selected} transfer={t} />}
            {selection === "notDues" && (
              <p className="match-preview">This will exclude the transfer from dues matching. No member will be paid by this transfer.</p>
            )}
            {(selected || selection === "notDues") && (
              <div ref={confirmation} className="mt-4 flex scroll-mb-8 flex-wrap items-center gap-2">
                <Button kind="primary" disabled={busy} onClick={() => selected ? confirm(selected.memberIds) : void ctx.answer(t._id, "notDues", [])}>
                  {busy ? "Saving…" : selected ? "Confirm match" : "Confirm not dues"}
                </Button>
                <Button kind="ghost" disabled={busy} onClick={() => setSelection(null)}>Cancel</Button>
              </div>
            )}
            <div className="question-tools">
              <button ref={picker} type="button" disabled={busy} onClick={(event) => preview(event.currentTarget, "manual")}>Someone else…</button>
              <button type="button" disabled={busy} onClick={(event) => preview(event.currentTarget, "notDues")}>It is not dues</button>
              {canCompare && <button type="button" className="compare-link" onClick={compare}>Compare ledgers <span aria-hidden="true">→</span></button>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function LatestAnswer({ previous }: { previous?: BoardContext["data"] }) {
  const ctx = useBoard();
  const { data } = ctx;
  const latest = data.answers.find((answer) => !answer.undoneAt && answer.atVersion === data.batch.version);
  if (!latest) return null;
  const transfer = ctx.transfer.get(latest.transferId);
  if (!transfer) return null;
  const before = previous?.batch.version === latest.atVersion - 1 ? previous : undefined;
  const placed = before?.transfers.filter((t) =>
    t.mark?.label === "needsQuestion" && ctx.transfer.get(t._id)?.mark?.label === "placed") ?? [];
  const changes = before?.members.filter((m) => m.mark?.label !== ctx.member.get(m._id)?.mark?.label) ?? [];
  return (
    <section className="saved-match rise" aria-label="Latest answer">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker">Answer saved · {latest.byName}</p>
        <Button disabled={ctx.busy} size="sm" onClick={() => void ctx.undo(latest._id)}>Undo</Button>
      </div>
      <h3>{transfer.reference || shortDate(transfer.date)} · {money(transfer.amount)}</h3>
      <p>{latest.kind === "ruleOut" ? "Ruled out " : latest.kind === "confirm" ? "Confirmed for " : ""}{who(ctx, latest.memberIds)}</p>
      {placed.length > 0 && <p className="mt-3 text-sm text-soft"><strong>{plural(placed.length, "transfer")} placed</strong> · {listNames(placed.map((row) => row.reference || shortDate(row.date)))}</p>}
      {changes.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3 text-sm">
          <h4 className="font-semibold">Who changed</h4>
          <ul>
            {changes.map((m) => {
              const current = ctx.member.get(m._id)?.mark;
              return current && m.mark && (
                <li key={m._id} className="flex flex-wrap justify-between gap-x-2 py-1.5">
                  <span>{m.name}</span>
                  <span className="text-soft">{MEMBER[m.mark.label].text} → <strong className="text-ink">{MEMBER[current.label].text}</strong></span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
