import { useRef, useState } from "react";
import { Opening } from "../components/Opening";
import { Button, Mark } from "../components/ui";
import { MEASURED, TOUR } from "../lib/demo";
import { go } from "../lib/router";
import { useWorkspaceLink } from "../lib/useWorkspaceLink";
import "./Home.css";

const families = [
  {
    street: "Mill Road", names: "Maya, Sofia and Mateo", sum: "35 + 35 + 35",
    owing: "Diego Garcia", due: "70.00",
    explanation: "The transfer marked LEO covers Leo Garcia. Diego is the only Garcia left unpaid.",
    leo: "Leo Garcia", novak: "Leo Novak", maya: "Maya Novak",
  },
  {
    street: "Elm Street", names: "Diego and Leo", sum: "70 + 35",
    owing: "Sofia and Mateo Garcia", due: "35.00 each",
    explanation: "The transfer marked MAYA covers Maya Garcia. Sofia and Mateo are the only Garcias left unpaid.",
    leo: "Leo Novak", novak: "Maya Novak", maya: "Maya Garcia",
  },
];

function Example() {
  const [index, setIndex] = useState(0);
  const result = useRef<HTMLDivElement>(null);
  const family = families[index];
  const preview = (i: number) => {
    setIndex(i);
    // On short phones the result sits below the choices.
    requestAnimationFrame(() => result.current?.scrollIntoView({ block: "nearest" }));
  };
  return (
    <section className="home-example" id="example" tabIndex={-1} aria-labelledby="example-heading">
      <div>
        <p className="kicker">Riverside Community Sports Club · Example</p>
        <h2 id="example-heading">Same total.<br />Different people.</h2>
        <p>The bank only says GARCIA. Try each family to see who would still owe dues after counting the other payments.</p>
        <div className="home-choices" role="group" aria-label="Preview which family the transfer covers">
          {families.map((f, i) => (
            <button key={f.street} aria-pressed={i === index} onClick={() => preview(i)}>
              <span><strong>{f.street}</strong><span>{f.names}</span></span>
              <span className="num">{f.sum}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="sample-paper">
        <div className="sample-ink">
          <div className="flex items-center justify-between gap-3"><Mark /><span>Bank transfer · 2 Nov</span></div>
          <div className="sample-line"><span>GARCIA</span><span className="num">105.00</span></div>
        </div>
        <div className="sample-details">
          <div ref={result} className="scroll-mb-6" aria-live="polite" aria-atomic="true">
            <p className="kicker">If this covers {family.street}</p>
            <h3>{family.owing}</h3>
            <p className="sample-due">would still owe <strong>{family.due}</strong></p>
            <p className="mt-4 text-soft">{family.explanation}</p>
          </div>
          <details>
            <summary>See the other transfers</summary>
            <p className="mb-3 text-sm text-soft">Each member’s dues can be covered once. Here’s how the other payments fit.</p>
            {([["3 Nov", "LEO", family.leo], ["4 Nov", "NOVAK", family.novak], ["5 Nov", "MAYA", family.maya]]).map(([date, ref, name]) => (
              <div key={ref} className="sample-row"><span>{date}</span><span className="num">{ref}</span><span>{name}</span><span className="num">35.00</span></div>
            ))}
          </details>
          <button className="mt-2 min-h-11 font-medium text-action hover:underline" onClick={() => go("/demo")}>Open the demo <span aria-hidden="true">→</span></button>
        </div>
      </div>
      <div className="home-challenge">
        <span>What if seven family members pay in stages?</span>
        <Button kind="link" onClick={() => go("/challenge")}>
          Try the matching challenge <span aria-hidden="true">→</span>
        </Button>
        <span className="mt-4">Does it ever guess a name? Not once across 1,000 made-up clubs.</span>
        <Button kind="link" href={MEASURED} target="_blank" rel="noreferrer">
          See how it was measured <span aria-hidden="true">↗</span>
        </Button>
      </div>
    </section>
  );
}

const steps = [
  ["Start with the member list", "Type names, paste rows from a spreadsheet, upload a CSV or reuse a previous list. Add a bank export or enter new payments as they arrive."],
  ["Match payments together", "Dues Detective checks the amounts and references together. A payment can cover several people in one household. The sender’s name is only a hint."],
  ["Ask the question that helps most", "When two matches change who owes dues, compare the people affected. Get the answer from the payer or your records, then confirm it. You can undo it in Activity."],
  ["Keep a record", "Save a numbered report with each member’s status and the reason. Download a CSV or send it to a connected Google Sheet. Later answers won’t change that copy."],
];

function HowItWorks() {
  const [selected, setSelected] = useState(0);
  return (
    <section className="how" aria-labelledby="how-heading">
      <div className="how-frame">
        <div className="how-copy">
          <p className="kicker">How it works</p>
          <h2 id="how-heading">From names<br />to dues report.</h2>
          {steps.map(([name, text], i) => (
            <div key={name} className="how-step">
              <h3>
                <button aria-expanded={selected === i} aria-controls={`step-${i}`} onClick={() => setSelected(i === selected ? -1 : i)}>
                  <span className="num">0{i + 1}</span>{name}
                  <span aria-hidden="true">{selected === i ? "−" : "+"}</span>
                </button>
              </h3>
              <p id={`step-${i}`} hidden={i !== selected}>{text}</p>
            </div>
          ))}
        </div>
        <FileIllustration step={selected} />
      </div>
    </section>
  );
}

/** A fictional bank slip, with the club's working copy on top. */
function FileIllustration({ step }: { step: number }) {
  const final = step === 3;
  const slip = [
    ["Members.csv", "Maya Garcia", "Sofia Garcia", "Mateo Garcia"],
    ["GARCIA", "Mill Road", "or Elm Street", "One transfer"],
    ["Who paid?", "Mill Road", "Elm Street", "Ask the payer"],
    ["Dues report", "Members", "Transfers", "November 2026"],
  ][Math.max(0, step)];
  const amounts = [["35.00", "35.00", "35.00"], ["105.00", "105.00", "105.00"], ["?", "?", ""], ["63", "42", ""]][Math.max(0, step)];
  return (
    <div className="paper-art" aria-hidden="true">
      <div className="art-slip art-back">
        <div className="art-code">Riverside · November</div>
        <strong>Bank.csv</strong>
        <div>GARCIA <b>105.00</b></div><div>LEO <b>35.00</b></div>
        <div>NOVAK <b>35.00</b></div><div>MAYA <b>35.00</b></div>
      </div>
      <div className="art-slip art-front">
        <div className="art-code"><Mark />{final ? "Snapshot" : "Club copy"}</div>
        <strong key={step} className="rise">{slip[0]}</strong>
        {slip.slice(1).map((name, i) => <div key={name}>{name}<b>{amounts[i]}</b></div>)}
        <div className="art-bars" />
      </div>
    </div>
  );
}

const questions = [
  ["How do I know a match is right?", <>A name is written only when it holds in <strong>every</strong> way the books can balance, and a second solver checks it again in a Daytona sandbox. We tested 1,000 made-up clubs where families share surnames. A first-match rule put 8,455 of 17,854 transfers on the wrong people. Dues Detective wrote no wrong name and asked about the rest.</>],
  ["What do the transfer labels mean?", <>A <strong>placed</strong> transfer covers the same members in every valid match. <strong>Does not matter</strong> means the transfer can move without changing who is paid. <strong>Needs a question</strong> means someone’s status depends on the answer. <strong>Fits no one</strong> means the amount has no match under the current rules.</>],
  ["What if someone paid part of their dues?", "For instalments, confirm each payment for the same individual. To find possible part payments in a bank export, turn off “Amounts are paid in full” under Matching settings. You can also tell Dues Detective if your account receives money for things other than dues."],
  ["Who can see the files I upload?", "Only you can open your groups. Remove account numbers before uploading. You can delete a dues period from More options. If you export a report to Google Sheets, that sheet’s sharing settings apply."],
  ["Does it contact members or move money?", "No. You choose which payment details to enter or import. It doesn’t connect to your bank, collect payments or send reminders."],
  ["Can I try it without signing in?", "Yes. The demo uses a fictional sports club with 63 members and 42 transfers. Your browser gets a private copy, scheduled for deletion after 24 hours."],
] as const;

export function Home() {
  const { session, openGroups, link } = useWorkspaceLink();
  return (
    <>
      <main className="home">
        <Opening />
        <Example />
        <HowItWorks />
        <section className="home-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Before you<br />get started.</h2>
          <div>
            {questions.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </section>
      </main>
      <footer className="home-footer">
        <div>
          <h2>Try the club’s books.</h2>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button onClick={() => go("/demo")}>Open the demo <span aria-hidden="true">→</span></button>
            {session.enabled && <button disabled={session.loading} {...link}>{openGroups ? "My groups" : "Sign in with your account"}</button>}
          </div>
          <div className="footer-links">
            <span className="flex items-center gap-2 font-bold"><Mark />Dues Detective</span>
            <span>Built for Build Break on Convex with Daytona, Composio, WorkOS and Sentry.</span>
            <a href="/watch.html">Watch the 49-second demo</a>
            <a href={TOUR} target="_blank" rel="noreferrer">2-minute tour ↗</a>
            <a href="https://github.com/leothatguy/dues-detective" target="_blank" rel="noreferrer">Source on GitHub ↗</a>
          </div>
        </div>
      </footer>
    </>
  );
}
