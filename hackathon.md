# Hackathon log

- **Project:** Dues Detective
- **Event:** Build Break
- **What it does:** Matches a club's bank transfers to its member list, shows every way the books could balance, and asks the treasurer the one question that settles the most members instead of guessing who paid.
- **Live app:** https://kindhearted-bullfrog-31.convex.site
- **Repo:** https://github.com/leothatguy/dues-detective
- **Frontend:** Convex static hosting
- **Convex deployment:** https://kindhearted-bullfrog-31.convex.cloud
- **Components:** @convex-dev/workflow, @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, workos, daytona, composio, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, crons, scheduled functions, realtime queries, registered components, typed environment variables
- **Auth:** WorkOS
- **AI models:** none
- **Started:** 2026-12-22T17:06:44Z
- **Last updated:** 2026-12-23T08:07:04Z

## Partner evidence

- **Convex:** the whole backend. The matching engine runs inside the mutation that stores an answer, so the answer and every label that follows from it commit together and reach every open browser at once; a version number on each batch rejects late results (`convex/schema.ts`, `convex/solve.ts`, `convex/answers.ts`, `convex/batches.ts`, `convex/matching.ts`, `convex/crons.ts`)
- **WorkOS:** AuthKit sign-in for treasurers and one WorkOS organisation per group; the demo needs no sign-in (`convex/auth.config.ts`, `convex/orgs.ts`, `src/lib/session.tsx`)
- **Daytona:** a fresh sandbox per run for Google OR-Tools CP-SAT, an independent exact solver that re-proves every label and finds the valid ledger that differs most from the first; it is sent member indexes only (`convex/daytona.ts`, `convex/solve.ts`)
- **Composio:** writes each frozen report into a new tab of a Google Sheet, with Composio holding the Google sign-in (`convex/sheets.ts`, `convex/reports.ts`)
- **Sentry:** spans and errors for the sandbox and sheet actions, an alert if the two solvers ever disagree, and browser errors (`convex/monitoring.ts`, `src/main.tsx`)

## What makes it different

A transfer marked `GARCIA 105.00` can fit two adults, or three children, of the
same family. Tools that take the first match mark someone paid who did not pay.
Dues Detective treats the whole batch as one constraint problem:

- A match is called certain only when **no other valid matching of the whole batch exists**.
- Unclear transfers are split into those that change who is paid and those that do not, so the treasurer is asked only about the first kind.
- Two complete ledgers that both balance are shown side by side, with the members who differ.
- The next question is the transfer whose worst-case answer settles the most undecided members. In the demo, 1 answer settles 4 unclear transfers.

No AI model is involved in the matching. Every label is a proved fact about the
batch, checked two independent ways.

## What a judge can check in one minute

Open the app, press **Try the demo batch** (no sign-in, made-up names). The
board opens with 42 transfers: 35 placed, 2 that do not matter, 4 that need a
question, 1 that fits no one. Open **Two ledgers** to see both valid matchings.
Answer the question: all 4 settle at once. Untick an assumption on the right
and the labels are worked out again. Write a report and download it.

## Log

### 2026-12-22 - 4bcc60e
Built the matching engine as pure TypeScript: possible matches from amounts and
reference text, groups of transfers that compete for the same members, every
valid ledger listed (or each fact proved one at a time when there are too many),
labels for transfers and members, the best next question, and two ledgers that
differ as much as possible. Tests compare it with a brute-force definition of
every label on 400 random batches in both modes, and pin the demo batch
(`convex/matching.ts`, `tests/matching.test.ts`, `tests/demo.test.ts`).

### 2026-12-22 - 089ef69
Built the Convex backend on a local deployment. Schema with 11 tables and their
indexes. `resolve` runs the engine inside the mutation that stores an answer or
changes an assumption, and writes only the labels that changed, so the board is
live for every viewer. A Workflow component run waits for answers to settle,
calls the Daytona action, and stores the result only if `batches.version` has
not moved. A Rate Limiter component guards demo starts, answers, uploads,
sandbox runs and sheet writes. The Static Hosting component serves the built
React app from the same deployment. A cron deletes demo copies after 24 hours.
Convex features: schema, indexes, queries, mutations, actions, crons, scheduled
functions, components, typed environment variables (`convex/schema.ts`,
`convex/convex.config.ts`, `convex/solve.ts`, `convex/answers.ts`,
`convex/batches.ts`, `convex/reports.ts`, `convex/crons.ts`).

Wrote the CP-SAT cross-check for a Daytona sandbox and proved the script on
this machine: `tests/cpsat.test.ts` runs the same Python the sandbox receives
(OR-Tools 9.15) and finds no disagreement with the engine on the demo batch
under all four assumption settings, or on 400 random batches in both engine
modes; its farthest ledger matches the engine's Ledger B wherever the engine
could list every ledger. A solver timeout stops the run and is never read as a
fact (`convex/daytona.ts`, `tests/cpsat.test.ts`).

Wrote the Google Sheets report through Composio, WorkOS sign-in with one
organisation per group, and Sentry around the outside calls (`convex/sheets.ts`,
`convex/orgs.ts`, `convex/auth.config.ts`, `convex/monitoring.ts`). These three
and the live Daytona call are written against the current SDKs and type-check,
but at this commit have not been run with real keys. With no keys set the app
says so on the board and falls back to the built-in check and CSV reports.
With an unusable sandbox key, the workflow recorded the run as failed and the
labels stood; a run overtaken by a newer answer was marked stale and changed
nothing.

### 2026-12-22 - 38d27ea
Built the React front end: the board with live labels, the question card, the
two-ledger view, member and transfer tables with the reason for every label,
assumption switches, numbered reports with CSV download, an activity list with
undo, CSV upload with column guessing, and a phone layout
(`src/pages/Board.tsx`, `src/components/board/`, `src/pages/Upload.tsx`,
`tests/csv.test.ts`). Walked the demo path in a headless browser, against the
dev server and against the production build served by Convex static hosting on
the local backend: the demo opened in under a second, 1 answer settled 4
transfers, and there were no console errors. An answer given in one tab showed
in a second tab in about half a second with no reload.

### 2026-12-23 - 29b6225
Deployed to Convex cloud. The backend runs on the production deployment and the
built React app is served from the same deployment by the Static Hosting
component, so there is no second host. Walked the demo path on the live address
in a headless browser: the demo opened in about 2 seconds, 1 answer settled 4
transfers and showed in under a second, the report was written, and there were
no console errors (`convex/convex.config.ts`, `package.json`).

Switched on WorkOS sign-in on the live site. A WorkOS AuthKit environment was
created through the Convex integration, its client id and key were set on the
deployments, and its redirect addresses and allowed origins are set from
`convex.json` on each push. Checked in a headless browser that the sign-in
button appears and reaches the hosted AuthKit page with no redirect error. A
full sign-in by a person, creating a group and uploading a batch have not been
done yet. The board still says the cross-check has no sandbox key: the Daytona,
Composio and Sentry keys are not set (`convex.json`, `convex/auth.config.ts`,
`src/lib/session.tsx`).
