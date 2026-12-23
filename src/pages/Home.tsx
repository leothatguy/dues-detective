import { Button, Card, Chip } from "../components/ui";
import { go } from "../lib/router";
import { useSession } from "../lib/useSession";

export function Home() {
  const session = useSession();
  return (
    <div>
      <section className="ledger-paper border-b border-rule">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber">For clubs, cooperatives and associations</p>
            <h1 className="mt-4 font-display text-5xl leading-[1.04] tracking-tight sm:text-6xl">
              Who <em className="text-pine">actually</em> paid?
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-soft">
              A transfer marked <span className="num rounded bg-sheet px-1.5 py-0.5 text-base text-ink">GARCIA</span> can fit more than one member.
              Most tools pick the first who fits. Dues Detective shows you every way the books could balance,
              then asks the one question that settles the most.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button kind="primary" className="!px-5 !py-3 !text-base" onClick={() => go("/demo")}>Try the demo batch</Button>
              {session.enabled && (
                <Button className="!px-5 !py-3 !text-base" onClick={() => (session.signedIn ? go("/groups") : session.signIn())}>Use your own files</Button>
              )}
            </div>
            <p className="mt-4 text-sm text-faint">No sign-in for the demo. It uses made-up names and takes about a minute.</p>
          </div>
          <CaseFile />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            ["It never guesses", "A match is called certain only when no other valid matching exists. Everything else is shown as unclear, with the reason."],
            ["It asks as little as possible", "Some unclear transfers change who is paid and some do not. You are only asked about the ones that matter, in the order that settles the most."],
            ["It moves no money", "It reads two files and writes a report. No bank connection, no payments, and nobody is marked paid without you."],
          ].map(([title, body], i) => (
            <Card key={title} className="p-6">
              <span className="num text-xs text-faint">0{i + 1}</span>
              <h2 className="mt-2 font-display text-2xl">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-soft">{body}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="border-y border-rule bg-sheet">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl">How it works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            {[
              ["Load two files", "The member list with what each member owes, and the bank export for the same period. CSV is enough."],
              ["Every possible match", "The amounts must add up. The reference narrows the list: a code or full name points at one member, a surname at a few, a blank at anyone who fits."],
              ["Every valid ledger", "It checks all the ways the whole batch can be matched at once, so one transfer's answer can settle another."],
              ["One question at a time", "It asks about the transfer whose answer settles the most members, and keeps a record of who answered and when."],
            ].map(([title, body], i) => (
              <li key={title}>
                <span className="num flex h-8 w-8 items-center justify-center rounded-full bg-pine text-sm text-paper">{i + 1}</span>
                <h3 className="mt-3 font-medium">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-soft">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl">Four labels, no grey area</h2>
          <dl className="mt-6 space-y-4 text-sm">
            {([
              ["pine", "Placed", "The transfer goes to the same member in every valid matching."],
              ["slate", "Does not matter", "It could go to more than one member, but the same people are paid either way. Nobody needs chasing."],
              ["amber", "Needs a question", "It could go to more than one member, and the answer changes who is marked paid."],
              ["brick", "Fits no one", "No member's amount fits. Usually a short payment, a duplicate, or money that is not dues."],
            ] as const).map(([tone, label, body]) => (
              <div key={label} className="flex gap-4">
                <dt className="w-36 shrink-0"><Chip tone={tone}>{label}</Chip></dt>
                <dd className="leading-relaxed text-soft">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2 className="font-display text-3xl">Your members' data</h2>
          <ul className="mt-6 space-y-3 text-sm leading-relaxed text-soft">
            <li>The demo uses invented names. Your copy is private to your browser and deleted after 24 hours.</li>
            <li>A batch you upload is visible only to you when signed in, and you can delete it at any time.</li>
            <li>Member lists and bank rows are personal data. Remove account numbers before you upload.</li>
            <li>The sender's name is never used to decide a match. A parent or partner often pays.</li>
          </ul>
        </div>
      </section>

      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-faint sm:px-6">
          <span>Built for Build Break on Convex, with Daytona, Composio, WorkOS and Sentry.</span>
          <a className="underline underline-offset-2 hover:text-ink" href="https://github.com/leothatguy/dues-detective" target="_blank" rel="noreferrer">Source on GitHub</a>
        </div>
      </footer>
    </div>
  );
}

/** A picture of the idea: one transfer, two valid ledgers. */
function CaseFile() {
  return (
    <div className="relative">
      <div className="rounded-2xl border border-rule-strong bg-sheet p-5 shadow-[0_18px_40px_-24px_rgba(28,26,21,0.45)]">
        <div className="flex items-center justify-between text-xs text-faint">
          <span className="font-semibold uppercase tracking-wider">Bank export · 2 Nov</span>
          <Chip tone="amber">Needs a question</Chip>
        </div>
        <div className="mt-3 flex items-baseline justify-between border-b border-dashed border-rule-strong pb-3">
          <span className="num text-lg">GARCIA</span>
          <span className="num text-2xl font-medium">105.00</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-pine/25 bg-pine-soft/50 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-pine">Ledger A</p>
            <p className="mt-1.5 text-sm font-medium leading-snug">Diego Garcia and Leo Garcia</p>
            <p className="num mt-1 text-xs text-soft">70.00 + 35.00</p>
            <p className="mt-3 text-xs text-brick">Sofia and Mateo not paid</p>
          </div>
          <div className="rounded-xl border border-plum/25 bg-plum-soft/50 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-plum">Ledger B</p>
            <p className="mt-1.5 text-sm font-medium leading-snug">Maya, Sofia and Mateo Garcia</p>
            <p className="num mt-1 text-xs text-soft">35.00 + 35.00 + 35.00</p>
            <p className="mt-3 text-xs text-brick">Diego not paid</p>
          </div>
        </div>
        <p className="mt-4 rounded-lg bg-paper px-3 py-2.5 text-sm leading-relaxed">
          Both balance. <strong className="font-medium">One answer here settles three more transfers</strong> that hang on it.
        </p>
      </div>
      <div className="absolute -bottom-4 -right-3 hidden rotate-3 rounded-lg border border-amber/40 bg-amber-soft px-3 py-1.5 text-xs font-medium text-amber shadow-sm sm:block">
        1 question instead of 4
      </div>
    </div>
  );
}
