# Hackathon log

- **Project:** Dues Detective
- **Event:** Build Break
- **What it does:** Helps club treasurers match dues to bank transfers, compare valid ledgers and ask the question that resolves the most uncertainty about who paid.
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
- **Last updated:** 2026-12-25T12:39:18Z

## Partner evidence

- **Convex:** A mutation saves the treasurer's decision and recalculates the affected labels together. Live queries update the board and group totals. Workflow schedules the independent check, and a batch version prevents a late result overwriting a later correction. Rate Limiter protects external calls. Static Hosting serves the app and walkthrough (`convex/schema.ts`, `convex/convex.config.ts`, `convex/answers.ts`, `convex/solve.ts`, `convex/orgs.ts`, `convex/crons.ts`)
- **WorkOS:** AuthKit signs treasurers in. Group creation provisions a WorkOS organisation and admin membership. Tested the signed-in path with a test account on December 23. The fictional demo needs no account (`convex/auth.config.ts`, `convex/orgs.ts`, `src/lib/session.tsx`)
- **Daytona:** Google OR-Tools CP-SAT independently checks competing allocations in a sandbox. It receives indexed choices without names, amounts or bank references. The December 25 production demo returned 34 checks in agreement (`convex/daytona.ts`, `convex/matching.ts`, `convex/solve.ts`)
- **Composio:** A treasurer can create or link a spreadsheet. New reports write a frozen set of rows to a new tab. Verified live demo tabs on December 23 and 25. File creation was tested with simulated responses (`convex/sheets.ts`, `convex/reports.ts`, `tests/sheets.test.ts`)
- **Sentry:** Browser errors, action timings and alerts on solver disagreements. The browser disables user information and URL query parameters in its collection settings (`convex/monitoring.ts`, `src/main.tsx`)

## Try the decision

[Start the demo](https://kindhearted-bullfrog-31.convex.site/demo) or
[watch the 49-second walkthrough](https://kindhearted-bullfrog-31.convex.site/watch.html).
The club and its 63 members are fictional.

1. Choose **Compare ledgers**. The 105.00 GARCIA payment fits two families.
   The other transfers leave 70.00 outstanding in both ledgers. Either
   Diego owes it all, or Sofia and Mateo owe 35.00 each.
2. Choose **Back to matches** and **Read sample reply**. Select Mill Road.
   **Review** previews the effect. **Confirm** saves the answer.
3. The number of transfers needing a question falls from four to zero.
   The decision also resolves LEO, NOVAK and MAYA. Open Diego’s reminder
   draft, close it, then try **Undo** and compare the other outcome.
4. Priya's short payment is a separate issue. With full payment required,
   her 40.00 transfer stays under review and no reminder is offered.

A transfer can be certain even when several complete ledgers fit. The same
members must receive it in every valid allocation under the selected rules.
A search that runs out of time leaves the unresolved facts open. If the
independent check disagrees, the app pauses new reports and reminders.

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

### 2026-12-23 - 6a0d847
Ran the three remaining partner integrations with real keys, on the
development deployment first and then on the live site.

Daytona: the first live run was refused. Keys made in the Daytona dashboard
belong to the API that SDK 2.x calls `v0`, and the action was calling `v2`.
Moved it to `daytona.v0`: the sandbox is created straight from a declared
image (Python 3.12 with OR-Tools 9.15), which Daytona built in 50 seconds the
first time and starts in under 3 seconds after that. The sandbox is ephemeral,
so Daytona removes it even if the action dies before deleting it. On the live
site the board now reads "CP-SAT re-proved every label in a fresh Daytona
sandbox: 34 checks. Both agree." (`convex/daytona.ts`).

Composio: connected a Google account through a Composio link and wrote demo
reports to a real sheet from the live site in 4 to 8 seconds. Read the sheet
back through Composio to confirm: a tab named after the report number, the
heading and totals rows, and all 63 member rows with their reasons. Each tab is
now made only as large as its report (67 rows by 6 columns here, headings
frozen) so a busy sheet stays far below Google's limit on cells
(`convex/sheets.ts`).

Sentry: the address is set for the Convex actions and for the browser build. A
test error thrown in the live page was accepted by Sentry. The spans and errors
sent from the Convex actions have not yet been looked at in the Sentry project
itself (`convex/monitoring.ts`, `src/main.tsx`).

The full demo walk-through still passes on the live site with all three on:
opened in about 2 seconds, 1 answer settled 4 transfers in under a second, no
console errors. Still not done: a full sign-in by a person, creating a group
and uploading a batch.

### 2026-12-23 - ff0885d
Walked the signed-in path on the live site in a browser, with a test user made
through the WorkOS API (so the email check of a first sign-up was not part of
it). Sign-in through the hosted AuthKit page worked and Convex accepted the
token. Creating a group also created its WorkOS organisation with the user as
admin. The upload page read the two sample files, guessed every column, and
the batch opened in about a second with the same labels as the demo: 35 placed,
2 that do not matter, 4 that need a question, 1 that fits no one. An answer
settled 4 transfers, the second solver agreed (38 checks), the report was
written under the user's name, and the activity list named who answered. A
visitor with no session saw "This batch is not available". Deleting the batch
removed its rows. Starting the Google connection for a group returned a
Composio link; finishing it needs a Google account and was not done.

Two faults found and fixed on the way:

- A reload signed the person out. WorkOS keeps the session in memory unless the
  app has its own sign-in domain. After a reload the app now goes through the
  hosted sign-in page once and returns to the same page, signed in; no token is
  stored in the browser. The board and upload pages wait for that before saying
  a batch is missing (`src/lib/session.tsx`, `src/pages/Board.tsx`,
  `src/pages/Upload.tsx`).
- Only the first action in a process reached Sentry. Convex reuses a process
  for later actions, and setting Sentry up a second time there stopped it
  recording. It is now set up once per process. On the development deployment
  every run of both actions sent its spans, in fresh and reused processes
  (`convex/monitoring.ts`).

### 2026-12-23 - 36cda6f
Redesigned the homepage and batch review around the same GARCIA transfer.
Treasurers can preview a match before saving it, see whose status changed
and undo the answer. Updated the group list, CSV previews, ledgers, activity
history and reports.

All 30 tests passed, including the CP-SAT comparisons. Tested the review and
undo flow in Chromium with fictional data and simulated services. Published
the frontend to development and then production. All 62 files matched each
target's build. Checked the homepage, demo and groups routes on both sites.
The backend was unchanged.

### 2026-12-24 - f02d4f2
Grouped the member list and bank export in one folder on the sign-in screen.
The folder label now shows the group name as the treasurer types. After
creating a group, the treasurer can see which columns each CSV needs.

Checked both loading messages above their spinners at five screen widths.
Tested group creation, cancellation and retries with fictional data in
Chromium. All 30 tests passed, including the CP-SAT comparisons. This
update has only been tested locally.

### 2026-12-24 - 00d2c09
The homepage and demo now open without a trip through hosted sign-in.
The groups page shows its layout while WorkOS and Convex confirm access.
It keeps the list up to date for a minute after leaving so a quick return
can show the groups immediately.

All 37 tests passed, including the solver comparisons. Checked sign-in,
retries and quick returns in Chromium at phone and desktop widths with
simulated service delays. The live site still runs the previous release.

### 2026-12-24 - dce9400
Added a white workspace header that stays in view while scrolling. The
account menu gives treasurers access to their groups, the demo and sign-out.
On phones, the group name sits above the new batch title. A recessed D now
frames the folder on the sign-in and group creation screens. The label
shows the group name as the treasurer types.

Batch tabs keep each label on one line, including Report with a count.
On desktop, the last section of the sidebar stays in view while the
member or transfer list scrolls. Scrolling up brings the totals back.

After connecting Google, a treasurer can create a spreadsheet named for the
group through Composio or link an existing file. Convex saves the choice
and prevents two tabs from creating a file at the same time.

All 52 tests passed, including the solver comparisons. Checked keyboard
navigation, long names, enlarged text and switching between groups and
batches in Chromium with fictional accounts. Also checked group creation,
cancellation and retries at 14 viewport and text size combinations.
Checked batch labels at 15 sizes, including enlarged text, and tested
scrolling in both directions, keyboard focus and mobile details offline.

Verified the create tool's input and output fields against the pinned
Composio version. Tested creation and two reports in the same spreadsheet
with simulated responses and ran 110 offline layout checks for setup.

Two requests from the local app stopped at Convex because the development
backend lacked `sheets:create`. Synced that backend and verified the action
in the function list. The app now distinguishes a missing action from a
lost reply. Replayed the error offline on desktop and mobile. No Drive
file was created in these checks. Production and both hosted frontends
were unchanged.

Group settings and saved reports now share the Google Sheets button.
Checked the paired actions offline from 320 to 1440 pixels wide and
verified CSV downloads with simulated reports. At double text size the
controls can wrap to keep every label readable. No deployment changes.

Review and Transfers now show the amount from the bank export beside
the dues from the member list. Treasurers can preview a match before
saving it. The preview lists individual status changes only when the
selected match determines the outcome.

Compared both Garcia previews with saved answers and undo in an
in-memory Convex database. All 57 tests passed. Ran the demo offline
at nine screen and text sizes and checked 87 transfer layouts, including
manual matches, cancellation, a failed save and retry. No live batch
was changed.

Confirm, Review and Someone else now share a row. A single verified match
starts selected. When several matches fit, the treasurer picks one and can
save it directly or preview its effects first. All 60 tests passed, along
with nine offline demo runs and 194 checks of the Transfers screen. These
covered keyboard selection, switching matches, retry and undo.

Treasurers can now ask a payer about a transfer, record evidence in
Activity, reuse a previous member list and draft a reminder for a verified
balance. A group dashboard shows collections and member history by batch.
New reports count a shared part payment once. The individual reminders
wait until the split is clear.

All 81 tests passed, including the independent solver comparison. Offline
checks covered 84 draft and note cases, 81 upload layouts and 188 dashboard
cases. Synced the development backend and verified its function list.
The hosted frontends and production backend stayed unchanged. No messages
were sent or real member records used in these checks.

### 2026-12-25 - b623832

Added a fictional payer reply to the opening demo question. Comparing ledgers
now preserves the selected household and its draft note. A confirmation shows
the exact linked transfers and changed statuses from consecutive versions.
The board, reminders and reports now agree on named short payments. A current
solver disagreement blocks new reports without changing older copies
(`src/components/board/Question.tsx`, `shared/collections.ts`,
`convex/reports.ts`, `tests/reportSafety.test.ts`).

All 86 tests passed, including the OR-Tools comparison. Ran 180 offline
interface checks at 16 screen and text sizes. An intercepted browser timing
sample omitted a test query parameter. Published the backend, frontend and
captioned walkthrough to development, then production.

On both hosted sites a fresh visitor opened the demo without signing in.
The initial board showed 42 transfers and both solvers agreed on 34 checks.
The production check showed 3.0 seconds. Confirming Mill Road placed all
four linked transfers. Verified Diego's 70.00 draft, Priya's report preview,
undo and video seeking. No message was sent and no live report was written
during these runs. The signed-in Google Drive flow was not repeated.

### 2026-12-25 - e6ae14d

Moved the walkthrough beside the demo button. The sample reply now tells
the visitor how to choose a household. On phones the collapsed batch details
show the independent check for the current version. A saved answer offers
drafts for members whose status changed and whose balances are clear.

Signed in through WorkOS and created a club using fictional data. October
collected 155.00 of 190.00. Reused the member list in November and collected
105.00 of 190.00. Saved both reports, checked drafts and verified that one
member's history showed 35.00 outstanding in October and paid in November.

Ran lint, type checks, the production build and all 89 tests including the
OR-Tools comparison. Checked layouts from 320 to 1920 pixels. Published
the frontend to development, checked the hosted demo and then published to
production. Both deployments agreed on 34 independent checks. The production
run took 2.4 seconds. Tested both households and undo. No messages were sent.

Composio wrote a report to the shared demo spreadsheet. Opened the new tab
with viewer access. Downloaded the saved CSV after undo and verified all 63
rows were still present. Diego owed 70.00 and Priya remained the only member
under review. The test club reached Google sign-in without completing consent,
so creation of a new spreadsheet in a treasurer's Drive remains unverified.

### 2026-12-25 - 25d346c

A treasurer can start a period before receiving money, add a household,
and enter payments as they arrive. Confirmed instalments for one member
keep separate bank rows. The [seven-person challenge](https://kindhearted-bullfrog-31.convex.site/challenge)
uses the matching engine to show why a surname and 105.00 still leave 20
possible trios after one member pays.

Added a one-use reply link. The payer needs no account and sees no member
list. The treasurer checks the reply before choosing a match. A saved
explanation connects the decision to the resulting reminder. Activity
can replay the reasoning without offering an outdated draft.

Ran lint, type checks, the production build and all 126 tests including
the OR-Tools comparison. Verified the hosted development site before
publishing the backend and frontend to production. On both deployments,
tried the conflict and correction, submitted a fictional reply from a second
tab, reloaded the saved four-transfer explanation, downloaded all three CSVs
and checked undo. Tested widths from 320 to 1250 pixels. Played and sought
through the updated 49-second walkthrough on both sites.

Signed in through WorkOS with the retained test user on each site. Started
without a bank file and added seven members owing 35.00 each. After the
first payment the family owed 210.00. After another payment for three
people it owed 105.00. The earlier saved CSV still showed six unpaid
members. Verified that payments of 25.00 and 40.00 cleared a separate
member's 65.00 dues. Used fictional data and CSV reports. No external
messages were sent and this check did not write to Google Sheets.

The next usability pass removed the file requirement. Type names with a
common amount, paste spreadsheet rows, upload CSVs or reuse an earlier
member list. Period names are checked when typing and in the Convex
transaction so two open tabs cannot start the same period twice. Older
periods retain their names. The group now opens with balances and actions
for the selected period. Review shows who still owes when there are no
matching questions. A treasurer can start from a name and edit the remaining
balance for an instalment.

Ran all 147 tests including OR-Tools, plus lint, type checks and build.
Exercised the hosted flows on development and production with a fictional
club and the retained WorkOS test user. Entered seven names without a file,
checked a pasted list, switched back to the typed entries and recorded the
first payment from the list of balances. Used the group shortcut for the
next three members. Compared the current and saved CSVs, added an eighth
member, checked both instalments, switched to an earlier period and checked
that the selector remembered it. Previewed reuse with eight members.

Also exercised the public demo through comparison, private reply, saved
explanation after reload, downloads, Activity and undo. Checked layouts at
320, 390, 768 and 1250 pixels. Verified both hosts served the refreshed
49-second clip, including playback and seeking. These are automated
rehearsals with fictional records. No independent treasurer study yet.
