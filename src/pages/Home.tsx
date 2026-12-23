import { useRef, useState } from "react";
import { Opening } from "../components/Opening";
import { Mark } from "../components/ui";
import { go } from "../lib/router";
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
          <button className="mt-2 min-h-11 font-medium text-action hover:underline" onClick={() => go("/demo")}>Open the demo batch <span aria-hidden="true">→</span></button>
        </div>
      </div>
    </section>
  );
}

export function Home() {
  return (
    <main className="home">
      <Opening />
      <Example />
    </main>
  );
}
