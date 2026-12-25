import { useState } from "react";
import { checkFamily, dues, family } from "../../shared/challenge";
import { Button, ButtonRow, Mark } from "../components/ui";
import { listNames, money, plural } from "../lib/format";
import { go } from "../lib/router";
import "./Challenge.css";

type Check = ReturnType<typeof checkFamily>;

function outcome(check: Check) {
  if (check.conflict) return {
    title: "Ada was counted twice",
    reason: "The first transfer already covers Ada. Correct the second answer before sending reminders.",
  };
  if (check.outstanding === undefined) return {
    title: `${check.matches} possible matches`,
    reason: "Ada is paid. The family name alone can’t tell us who else paid. Hold the remaining reminders.",
  };
  if (!check.reminders.length) return {
    title: "Everyone is paid",
    reason: "The later transfer covers all six remaining members. Nobody needs a reminder.",
  };
  return {
    title: `${money(check.outstanding)} still due`,
    reason: `Remind ${listNames(check.reminders)}. Each owes ${money(dues)}.`,
  };
}

function FamilyLedger({ check }: { check: Check }) {
  return (
    <section className="family-ledger" aria-labelledby="okoro-title">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="okoro-title">Okoro family</h2><Mark />
        </div>
        <div className="family-total">
          <span>{check.conflict ? "Check overlap" : `${check.paid} of ${family.length} paid`}</span>
          <span className="num">{money(check.received)} received</span>
        </div>
        <div className="family-strip" aria-hidden="true">
          {check.members.map((m) => <span key={m.memberId} data-label={m.label} />)}
        </div>
      </header>
      <ul>
        {check.members.map((m) => (
          <li key={m.memberId}>
            <span>{m.memberId}</span>
            <span className="family-status" data-label={m.label}>
              {m.label === "paid" ? (m.paidBy === "first" ? "Paid · 2 Nov" : "Paid · 11 Nov")
                : m.label === "conflict" ? "Conflict"
                  : m.label === "unpaid" && !check.conflict ? `${money(dues)} due` : "On hold"}
            </span>
          </li>
        ))}
      </ul>
      <div className="perforation" />
      <p className="family-total text-soft">
        <span>Total dues</span><strong className="num">{money(family.length * dues)}</strong>
      </p>
    </section>
  );
}

/** A disposable local exercise. Never open, write to or reset a visitor's demo batch. */
export function Challenge() {
  const [count, setCount] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const check = checkFamily(count, picked);
  const { title, reason } = outcome(check);
  const reply = family.slice(1, count + 1);
  const usingReply = check.answered && reply.every((name) => picked.includes(name));
  const change = (next: number) => {
    setCount(next);
    setPicked([]);
  };
  const toggle = (name: string) => {
    setPicked(picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name]);
  };

  return (
    <div className="workspace-frame family-challenge">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker">Matching challenge</p>
        <Button size="sm" onClick={() => change(0)}>Reset challenge</Button>
      </div>
      <h1 className="page-title">Who still owes dues?</h1>
      <p className="mt-3 text-soft">Seven Okoros owe {money(dues)} each. Ada paid first. Can you match a second payment without counting anyone twice?</p>
      <div className="family-case">
        <section className="family-controls" aria-label="Try a different transfer or answer">
          <div className="family-entry">
            <span>2 Nov <strong>ADA OKORO</strong></span>
            <span className="num">{money(dues)}</span>
          </div>
          <div className="family-entry">
            <span>11 Nov <strong>OKORO</strong></span>
            {count === 0 ? (
              <Button kind="primary" onClick={() => change(3)}>Add 105.00</Button>
            ) : (
              <div className="family-amount" role="group" aria-label="Change the later transfer">
                <Button size="sm" aria-label={count === 1 ? "Remove later transfer" : "Subtract 35.00"} onClick={() => change(count - 1)}>−</Button>
                <output className="num" aria-label="Later payment">{money(count * dues)}</output>
                <Button size="sm" aria-label="Add 35.00" disabled={count === family.length - 1} onClick={() => change(count + 1)}>+</Button>
              </div>
            )}
          </div>
          {count === 0 ? (
            <p className="mt-4 text-soft">A payment arrives for three more people. Add it to see what the family name can tell you.</p>
          ) : (
            <div className="family-answer">
              <p className="text-sm text-soft">Change the amount in steps of {money(dues)} to try a different payment.</p>
              <blockquote>
                <p className="kicker">Sample payer reply</p>
                “I paid for {listNames(reply)}.”
              </blockquote>
              <ButtonRow>
                <Button kind="primary" size="sm" onClick={() => setPicked(usingReply ? [] : reply)}>
                  {usingReply ? "Undo answer" : check.conflict ? "Correct with reply" : "Use payer’s reply"}
                </Button>
                <Button size="sm" onClick={() => setPicked(check.conflict ? [] : family.slice(0, count))}>
                  {check.conflict ? "Clear answer" : "Try counting Ada twice"}
                </Button>
              </ButtonRow>
              <details>
                <summary>Choose names yourself</summary>
                <p className="mb-2 text-sm text-soft">
                  Select {plural(count, "person", "people")} to try a match. Deselect a name to change it.
                </p>
                <ButtonRow>
                  {family.map((name) => (
                    <Button key={name} size="sm" aria-pressed={picked.includes(name)}
                      kind={picked.includes(name) ? "primary" : "quiet"}
                      disabled={check.answered && !picked.includes(name)} onClick={() => toggle(name)}>{name}</Button>
                  ))}
                </ButtonRow>
              </details>
            </div>
          )}
          <div className="family-result" role="status" aria-atomic="true" data-conflict={check.conflict}>
            {check.answered && <p className="mb-2 text-sm text-soft">Your answer · {listNames(picked)}</p>}
            <h2>{title}</h2>
            <p className="mt-1 text-sm">{reason}</p>
          </div>
        </section>
        <FamilyLedger check={check} />
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-soft">Fictional data. The matching engine runs in this tab and leaves your batches untouched.</p>
        <Button kind="link" onClick={() => go("/demo")}>Open the full demo <span aria-hidden="true">→</span></Button>
      </footer>
    </div>
  );
}
