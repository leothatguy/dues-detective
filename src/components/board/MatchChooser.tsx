import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, ButtonRow } from "../ui";
import { payerQuestion } from "../../lib/payerQuestion";
import { ConfirmationNote } from "./ConfirmationNote";
import { MessageDraft } from "./MessageDraft";
import { useBoard, who, type TransferRow } from "./context";
import { DuesBreakdown, MatchOutcome } from "./MatchReview";
import { MemberPicker } from "./MemberPicker";
import { choiceKey, notDues, placedChoice, type Match } from "./review";

type Props = {
  transfer: TransferRow;
  options: Match[];
  onConfirm: (ids: Match["memberIds"], note?: string) => Promise<void>;
  compare?: () => void;
  ruleOut?: (choice: Match) => ReactNode;
  showNotDues?: boolean;
  more?: ReactNode;
};

/** Both parents key the chooser by batch version and available choices. */
export function MatchChooser({ transfer, options, onConfirm, compare, ruleOut, showNotDues = true, more }: Props) {
  const ctx = useBoard();
  const { busy, data: { batch, run } } = ctx;
  const [asking, setAsking] = useState(false);
  const [notes, setNotes] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [selection, setSelection] = useState<string>();
  const [mode, setMode] = useState<"choose" | "preview" | "manual" | "exclude">("choose");
  const actions = useRef<HTMLDivElement>(null);
  const previewId = useId();
  const disputed = run?.batchVersion === batch.version && run.status === "disagreed";
  const initial = placedChoice(transfer.mark, disputed);
  const key = selection ?? (initial && choiceKey(initial));
  const selected = options.find((option) => choiceKey(option) === key);
  const noteKey = mode === "exclude" ? "exclude" : key;
  const preview = mode === "exclude" ? notDues : mode === "preview" ? selected : undefined;

  useEffect(() => {
    if (mode === "exclude") actions.current?.querySelector("button")?.focus({ preventScroll: true });
    if (mode === "preview" || mode === "exclude") actions.current?.scrollIntoView({ block: "nearest" });
  }, [mode]);

  const closeDraft = () => {
    setAsking(false);
    actions.current?.querySelector<HTMLButtonElement>(".ask-payer")?.focus();
  };
  const confirm = async (ids: Match["memberIds"], note?: string) => {
    setSaving(true);
    try {
      await onConfirm(ids, note?.trim() || undefined);
    } finally {
      setSaving(false);
    }
  };
  const cancel = () => {
    const trigger = mode === "manual" ? ".pick-members" : ".exclude-payment";
    if (mode === "exclude") setNotes((drafts) => ({ ...drafts, exclude: undefined }));
    setMode("choose");
    requestAnimationFrame(() => actions.current?.querySelector<HTMLButtonElement>(trigger)?.focus());
  };

  return (
    <>
      {options.length > 0 && (
        <>
          <div className="match-guide">
            <h3>Dues from the member list</h3>
            <span>{initial ? "Only one match fits" : "Select a match to confirm or review"}</span>
          </div>
          <div className="match-options" role="group" aria-label="Possible matches">
            {options.map((option) => {
              const id = choiceKey(option);
              return (
                <div className="match-choice" key={id}>
                  <button className="match-card" disabled={busy} aria-pressed={selected === option && mode !== "manual" && mode !== "exclude"}
                    onClick={() => {
                      setSelection(id);
                      if (mode !== "preview") setMode("choose");
                    }}>
                    <DuesBreakdown choice={option} amount={transfer.amount} />
                  </button>
                  {ruleOut?.(option)}
                </div>
              );
            })}
          </div>
        </>
      )}
      {more}
      <div ref={actions} className="match-actions scroll-mb-6">
        {mode === "manual" ? (
          <MemberPicker transfer={transfer} onCancel={cancel} onPick={confirm} />
        ) : mode === "exclude" ? (
          <ButtonRow>
            <Button size="sm" kind="primary" disabled={busy} onClick={() => void confirm([], notes.exclude)}>
              {saving ? "Saving…" : "Confirm not dues"}
            </Button>
            <Button size="sm" kind="ghost" disabled={busy} onClick={cancel}>Cancel</Button>
          </ButtonRow>
        ) : (
          <ButtonRow className="match-controls">
            {options.length > 0 && (
              <>
                <Button kind="primary" size="sm" disabled={busy || !selected}
                  aria-label={selected && !saving ? `Confirm match for ${who(ctx, selected.memberIds, selected.part)}` : undefined}
                  onClick={() => selected && key && void confirm(selected.memberIds, notes[key])}>
                  {saving ? "Saving…" : "Confirm"}
                </Button>
                <Button size="sm" disabled={busy || !selected} aria-expanded={!!preview} aria-controls={preview ? previewId : undefined}
                  onClick={() => setMode(preview ? "choose" : "preview")}>
                  Review
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className={preview ? "rotate-180" : ""}>
                    <path d="m2 4 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Button>
              </>
            )}
            <Button size="sm" className="pick-members" disabled={busy} onClick={() => setMode("manual")}>Someone else…</Button>
            {showNotDues && <Button size="sm" kind="ghost" className="exclude-payment" disabled={busy}
              onClick={() => setMode("exclude")}>It is not dues</Button>}
            {compare && <Button kind="ghost" size="sm" className="ml-auto text-action" onClick={compare}>Compare ledgers →</Button>}
          </ButtonRow>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-1 border-t border-dashed border-rule pt-1">
          <Button size="sm" kind="ghost" className="ask-payer text-action" disabled={busy}
            aria-expanded={asking} onClick={() => setAsking(!asking)}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 7.5A6 6 0 0 1 5.7 13L2 14l1-3A6 6 0 1 1 14 7.5ZM5.5 6.5h5m-5 2.5H9" />
            </svg>
            Ask the payer
          </Button>
          {mode !== "manual" && noteKey && (
            <ConfirmationNote key={noteKey} value={notes[noteKey]}
              onChange={(note) => setNotes((drafts) => ({ ...drafts, [noteKey]: note }))} />
          )}
        </div>
        {asking && <MessageDraft title="Ask the payer" message={payerQuestion(ctx.data.orgName, batch.period, transfer)} onClose={closeDraft} />}
        {preview && (
          <section id={previewId} className="match-preview text-sm" aria-live="polite">
            <h3 className="kicker mb-2">If you confirm</h3>
            <MatchOutcome transfer={transfer} choice={preview} />
            <p className="mt-2 text-xs text-soft">You can undo this in Activity.</p>
          </section>
        )}
      </div>
    </>
  );
}
