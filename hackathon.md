# Hackathon log

- **Project:** Dues Detective
- **Event:** Build Break
- **What it does:** Helps whoever collects a group's dues match bank transfers to members. It places a transfer only when the same members receive it in every valid ledger, shows the outcomes that change who still owes and asks about the rest.
- **Live app:** https://kindhearted-bullfrog-31.convex.site
- **Repo:** https://github.com/leothatguy/dues-detective
- **Frontend:** Convex static hosting
- **Convex deployment:** https://kindhearted-bullfrog-31.convex.cloud
- **Components:** @convex-dev/workflow, @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, workos, daytona, composio, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, crons, scheduled functions, realtime queries, paginated queries, registered components, typed environment variables
- **Auth:** WorkOS
- **AI models:** none
- **Started:** 2026-12-22T17:06:44Z
- **Last updated:** 2026-12-26T02:35:24Z

## Partner evidence

- **Convex:** The matching engine runs inside the mutation that stores a treasurer's decision, so the answer and every label it settles commit together and reach each open browser through live queries. A Workflow run waits for answers to settle, calls the second solver and stores its result only if `batches.version` has not moved. Rate Limiter guards the open demo, invitations and outside calls. Static Hosting serves the React app from the same deployment. A cron deletes demo copies after 24 hours (`convex/schema.ts`, `convex/convex.config.ts`, `convex/answers.ts`, `convex/solve.ts`, `convex/batches.ts`, `convex/crons.ts`)
- **WorkOS:** AuthKit signs treasurers in and Convex checks the token. Creating a group creates a WorkOS organisation with the owner as admin. A one-use invitation adds a second treasurer as a member of that organisation, and removal deletes the membership. Run on both deployments on December 25 with two test accounts. The demo needs no account (`convex/auth.config.ts`, `convex/orgs.ts`, `convex/team.ts`, `src/lib/session.tsx`)
- **Daytona:** Google OR-Tools CP-SAT re-proves every label in a fresh sandbox. It receives option indexes only, never names, amounts or references. A disagreement pauses new reports and reminders. The December 25 production demo returned 34 checks in agreement (`convex/daytona.ts`, `convex/solve.ts`, `tests/cpsat.test.ts`)
- **Composio:** Connects a treasurer's Google account, creates or links a spreadsheet and writes each saved report to a new tab. Demo tabs verified live on December 23 and 25. Creating a file in a treasurer's own Drive has run only against simulated responses (`convex/sheets.ts`, `convex/reports.ts`, `tests/sheets.test.ts`)
- **Sentry:** Browser errors, spans around the Daytona and Composio actions and an alert when the two solvers disagree. The browser sends no user details or URL query parameters (`convex/monitoring.ts`, `src/main.tsx`)

## Try the decision

[Start the demo](https://kindhearted-bullfrog-31.convex.site/demo) without an
account, [watch the 49-second walkthrough](https://kindhearted-bullfrog-31.convex.site/watch.html)
or the [two-minute tour](https://drive.google.com/file/d/195mmEhojDc0FwN0VuhfA4VSL21akuj8n/view).
The club and its 63 members are fictional.

1. **GARCIA 105.00** fits two families. Choose **Compare outcomes**: either
   Diego owes 70.00, or Sofia and Mateo owe 35.00 each.
2. Choose **Back to matches** and **Read sample reply**. Select Mill Road,
   then **Confirm**.
3. Payments needing an answer fall from 4 to 0. The one answer also places
   LEO, NOVAK and MAYA. Open Diego's reminder draft, then **Undo** and try
   the other family.
4. Priya's 40.00 falls short of her 70.00 dues. Her status stays open and
   she gets no reminder.

A label is a proved fact: the same members receive the transfer in every
valid allocation under the selected rules. A search that runs out of time
leaves the fact open. On 1,000 made-up clubs a first-match rule put 8,455 of
17,854 transfers on the wrong people and the engine wrote no wrong name
(`tests/measured.test.ts`). The [seven-person challenge](https://kindhearted-bullfrog-31.convex.site/challenge)
shows a 105.00 family payment that fits 20 different trios.

## Log

### 2026-12-22 - 4bcc60e
Wrote the matching engine in plain TypeScript. It finds the members each
transfer could cover from amounts and reference text, groups transfers that
compete for the same members, lists every valid ledger or proves each fact one
at a time, labels transfers and members and picks the question with the
highest guaranteed gain. Tests compare every label with a brute-force
definition on 400 random batches in both modes (`convex/matching.ts`,
`tests/matching.test.ts`, `tests/demo.test.ts`).

### 2026-12-22 - 38d27ea
Built the Convex backend and the React board. `resolve` runs the engine inside
the mutation that stores an answer or changes a rule and writes only the labels
that changed. A Workflow run waits for answers to settle, calls the Daytona
action and stores the result only if `batches.version` has not moved. Rate
Limiter guards demo starts, answers, uploads, sandbox runs and sheet writes.
Convex features: schema, indexes, queries, mutations, actions, crons, scheduled
functions, components, typed environment variables (`convex/schema.ts`,
`convex/solve.ts`, `convex/answers.ts`, `convex/batches.ts`, `convex/reports.ts`).
Ran the CP-SAT script the sandbox receives on this machine: no disagreement
with the engine on the demo under all four rule settings or on 400 random
batches (`convex/daytona.ts`, `tests/cpsat.test.ts`). An answer given in one
tab showed in a second tab in about half a second. WorkOS, Composio, Sentry
and the live Daytona call were written but not yet run with real keys.

### 2026-12-23 - 6a0d847
Deployed to Convex cloud with the React app served by the Static Hosting
component, and switched on WorkOS AuthKit. Ran Daytona, Composio and Sentry
with real keys, on development first and then on the live site. Daytona
refused the first run because dashboard keys belong to the API the SDK calls
`v0`. After the move the sandbox starts from a declared image (Python 3.12,
OR-Tools 9.15) in under 3 seconds and the board read "CP-SAT re-proved every
label in a fresh Daytona sandbox: 34 checks. Both agree." Composio wrote demo
reports to a real sheet in 4 to 8 seconds, and the tab read back through
Composio held all 63 member rows. Sentry accepted a test error from the live
page (`convex/daytona.ts`, `convex/sheets.ts`, `convex/monitoring.ts`).

### 2026-12-23 - 36cda6f
Walked the signed-in path on the live site with a test user made through the
WorkOS API. Creating a group also created its WorkOS organisation with the user
as admin. The two sample files gave 35 transfers placed, 2 that do not matter,
4 that need a question and 1 that fits no one. One answer settled 4 transfers,
the second solver agreed (38 checks) and a visitor without a session was
refused. Fixed two faults found on the way: a reload signed the person out, and
only the first action in a process reached Sentry (`src/lib/session.tsx`,
`convex/monitoring.ts`). Then rebuilt the homepage and review around the
GARCIA transfer, with a preview before saving and undo.

### 2026-12-24 - dce9400
A treasurer can create a spreadsheet for the group through Composio or link an
existing one, and Convex stops two tabs creating a file at once. Review shows
the bank amount beside the dues and previews which statuses a match would
change. Added questions for payers, evidence notes in Activity, reusable member
lists, reminder drafts for verified balances and a group dashboard with member
history. A shared part payment counts once and its reminders wait until the
split is clear (`convex/sheets.ts`, `shared/collections.ts`,
`src/pages/Groups.tsx`). All 81 tests passed. File creation ran against
simulated Composio responses, and production was unchanged that day.

### 2026-12-25 - e6ae14d
Added a fictional payer reply to the opening question. A solver disagreement
now blocks new reports without changing saved ones (`convex/reports.ts`,
`tests/reportSafety.test.ts`). Published to development, then production. A
fresh visitor opened the demo without signing in, both solvers agreed on 34
checks and the production check took 2.4 seconds. Signed in through WorkOS and
ran two periods for a fictional club, reusing the member list. Composio wrote a
report to the shared demo spreadsheet and the tab opened with viewer access.

### 2026-12-25 - 25d346c
A treasurer can start a period before any money arrives, type or paste names
instead of uploading files, add a household mid-period and enter payments as
they come. Instalments for one member keep separate bank rows. A one-use reply
link lets a payer answer without an account and without seeing the member
list. "Why this reminder?" links a reminder to the decision behind it, and
Activity replays earlier decisions. Period names are checked in the Convex
transaction so two tabs cannot start the same period twice
(`convex/transferRequests.ts`, `shared/periodChanges.ts`,
`shared/instalments.ts`, `src/pages/Upload.tsx`). All 147 tests passed.
Exercised these flows on both deployments with the WorkOS test user at widths
from 320 to 1250 pixels. These are automated rehearsals with fictional
records. No independent treasurer study yet.

### 2026-12-25 - 2a14675
Closed four limits.

- A newer bank export can be added to an open period. Rows already there are
  left out, and a row with the date and amount of a hand entry is held back
  until the treasurer ticks it (`shared/periodChanges.ts`, `convex/batches.ts`).
- An allowed difference covers bank fees and rounding. It applies only when
  nothing fits exactly, and totals show the difference apart. Brute force and
  CP-SAT agree with the engine on 400 more random batches
  (`convex/matching.ts`, `tests/matching.test.ts`, `tests/cpsat.test.ts`).
- A new period can carry unpaid balances forward. Balances still under review
  stay behind (`convex/batches.ts`, `src/pages/Upload.tsx`).
- An owner can invite treasurers with a one-use link stored as a digest. They
  work under their own name. Only the owner manages people, deletes periods
  and connects Google Sheets. WorkOS memberships follow the seats
  (`convex/team.ts`, `convex/orgs.ts`, `src/pages/Join.tsx`).

All 166 tests passed, with lint, type checks and build. Walked all four in
Chromium on development and then production, with two WorkOS test accounts and
fictional data, at widths from 320 to 1250 pixels. A repeated statement added
only its new row. A 34.50 transfer counted against 35.00 dues with 0.50 shown
as fees. A member started the next period owing 50.00 with 15.00 carried. The
second treasurer's payment showed their name on the owner's screen, and
removal closed their open period at once. On development the WorkOS API listed
the membership after joining and none after removal. The public demo walk
passed on production afterwards.

### 2026-12-26 - 0e5bbe5
Measured the engine against the truth. `tests/measured.test.ts` builds 1,000
made-up clubs where families share surnames, 36,262 members and 17,854
transfers, each with the members it really paid for. A first-match rule put
8,455 transfers on the wrong people. The engine wrote no wrong name in 392,999
checks while a truthful treasurer answered 10,153 questions. The run found a
fault: when the search budget ran out, an answered transfer was asked about
again. Fixed, with its own test (`convex/matching.ts`,
`tests/matching.test.ts`). All 168 tests passed. The demo walk passed on
development, then production. The home page links the test and the tour.
