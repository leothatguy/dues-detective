import { useConvex } from "convex/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, ButtonRow } from "../ui";
import { ConfirmationNote } from "./ConfirmationNote";
import { PayerRequest } from "./PayerRequest";
import { useBoard, who, type TransferRow } from "./context";
import { DuesBreakdown, MatchOutcome, MatchSummary } from "./MatchReview";
import { MemberPicker } from "./MemberPicker";
import { choiceKey, notDues, placedChoice, type Match } from "./review";

type Props = {
  transfer: TransferRow;
  options: Match[];
  onConfirm: (ids: Match["memberIds"], note?: string) => Promise<void>;
  compare?: ReactNode;
  ruleOut?: (choice: Match) => ReactNode;
  showNotDues?: boolean;
  more?: ReactNode;
};

/** Both parents key the chooser by batch version and available choices. */
export function MatchChooser({ transfer, options, onConfirm, compare, ruleOut, showNotDues = true, more }: Props) {
  const ctx = useBoard();
  const convex = useConvex();
  const { busy, data: { batch, run } } = ctx;
  const [asking, setAsking] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const optionsId = useId();
  const [notes, setNotes] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [selection, setSelection] = useState<string>();
  const [mode, setMode] = useState<"choose" | "preview" | "manual" | "exclude">("choose");
  const actions = useRef<HTMLDivElement>(null);
  const previewId = useId();
  const [comparing, setComparing] = useState(false);
  const comparisonId = useId();
  const comparison = useRef<HTMLElement>(null);
  const closeComparison = () => {
    setComparing(false);
    const trigger = actions.current?.querySelector<HTMLButtonElement>(".compare-ledgers");
    trigger?.focus({ preventScroll: true });
    trigger?.scrollIntoView({ block: "center" });
  };

  useEffect(() => {
    if (comparing) {
      comparison.current?.focus({ preventScroll: true });
      comparison.current?.scrollIntoView({ block: "start" });
    }
  }, [comparing]);
  const disputed = run?.batchVersion === batch.version && run.status === "disagreed";
  const initial = placedChoice(transfer.mark, disputed);
  const key = selection ?? (initial && choiceKey(initial));
  const selected = options.find((option) => choiceKey(option) === key);
  const noteKey = mode === "exclude" ? "exclude" : key;
  const choice = mode === "exclude" ? notDues : mode === "manual" ? undefined : selected;
  const preview = mode === "preview" ? selected : undefined;
  const many = options.length > 4;
  const visible = many && !showAll
    ? [options[0], selected && selected !== options[0] ? selected : options[1]]
    : options;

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
            <h3>{initial ? "One match fits" : "Suggested matches"}</h3>
            {many ? (
              <Button kind="link" size="sm" aria-expanded={showAll} aria-controls={optionsId}
                onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show fewer matches" : `See ${options.length} possible matches`}
              </Button>
            ) : <span>Dues from your member list</span>}
          </div>
          <div id={optionsId} className="match-options" role="group" aria-label="Possible matches">
            {visible.map((option) => {
              const id = choiceKey(option);
              return (
                <div className="match-choice" key={id}>
                  <button className="match-card" disabled={busy} aria-pressed={selected === option && mode !== "manual" && mode !== "exclude"}
                    onClick={() => {
                      setSelection(id);
                      if (mode !== "preview") setMode("choose");
                      if (many && showAll) {
                        setShowAll(false);
                        requestAnimationFrame(() => actions.current?.scrollIntoView({ block: "nearest" }));
                      }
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
        {choice && <MatchSummary transfer={transfer} choice={choice} />}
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
            <Button size="sm" className="pick-members" disabled={busy} onClick={() => { setComparing(false); setMode("manual"); }}>Someone else…</Button>
            {showNotDues && <Button size="sm" kind="ghost" className="exclude-payment" disabled={busy}
              onClick={() => { setComparing(false); setMode("exclude"); }}>It is not dues</Button>}
            {compare && <Button kind="ghost" size="sm" className="compare-ledgers ml-auto text-action"
              aria-expanded={comparing} aria-controls={comparing ? comparisonId : undefined}
              onClick={() => setComparing(!comparing)}>Compare outcomes <span aria-hidden="true">{comparing ? "−" : "+"}</span></Button>}
          </ButtonRow>
        )}
        {preview && (
          <section id={previewId} className="match-preview text-sm" aria-live="polite">
            <h3 className="kicker mb-2">What would change?</h3>
            <MatchOutcome transfer={transfer} choice={preview} />
            <p className="mt-2 text-xs text-soft">You can undo this in Activity.</p>
          </section>
        )}
        {compare && comparing && mode !== "manual" && mode !== "exclude" && (
          <section ref={comparison} id={comparisonId} tabIndex={-1} aria-label="Compare outcomes"
            className="my-4 rounded-lg border-y border-rule py-4"
            onKeyDown={(event) => { if (event.key === "Escape") closeComparison(); }}>
            <Button kind="link" size="sm" className="mb-3" onClick={closeComparison}>Back to matches</Button>
            {compare}
            <Button size="sm" className="mt-4" onClick={closeComparison}>Back to matches</Button>
          </section>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-1 border-t border-dashed border-rule pt-1">
          {!choice && !asking && <span className="text-sm text-soft">Not sure who it covers?</span>}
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
        {convex && <PayerRequest transfer={transfer} asking={asking} onClose={closeDraft}
          onAddNote={mode !== "manual" && noteKey && !notes[noteKey]
            ? (note) => setNotes((drafts) => ({ ...drafts, [noteKey]: note }))
            : undefined} />}
      </div>
    </>
  );
}
