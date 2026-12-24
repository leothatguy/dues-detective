# Dues Detective

**Who actually paid?** A tool for the treasurer of a club, cooperative or
association who has a member list, a bank export, and transfers that say only
`GARCIA 105.00`.

A transfer like that can fit more than one member. Most tools take the first
member who fits, and sometimes mark the wrong person as paid. Dues Detective
works out **every** way the whole batch could balance, then:

- marks a transfer **placed** only when it goes to the same member in every valid matching,
- marks it **does not matter** when the matchings differ but the same people end up paid,
- marks it **needs a question** when the answer changes who is paid,
- shows **two complete ledgers** that both balance and disagree, so you can see what is at stake,
- asks the **one question** whose answer settles the most members, and keeps a record of who answered.

It moves no money and connects to no bank. You supply a bank export and
a member list, then save a report when you are ready.

## Try it

Open the app and press **Try the demo batch**. No sign-in. The demo is a
made-up sports club: 63 members, 42 transfers. It opens with 35 transfers
placed, 2 that do not matter, 4 that need a question and 1 that fits no one.
Answer the first question and all 4 settle at once.

## Work through a dues period

1. In **My groups**, choose **New batch**. Upload a member CSV or choose
   **Reuse member list** to copy names, codes, households and dues from an
   earlier batch in that group. Check the preview and upload a fresh bank
   export. Each batch keeps its own copy of the list.
2. In **Review** or **Transfers**, choose **Ask the payer** for an editable
   question about a payment. Once you know who paid, select the match.
   **Add note** lets you record how you checked it. Confirming saves the
   note in **Activity**. Notes stay out of reports and messages.
3. In **Members**, select **Reminders** to find confirmed balances. Choose
   **Draft reminder** for the amount still owed. Unclear payments and
   household splits wait for review.
4. Open **Dashboard** on the group to see the selected batch's collections,
   outstanding balances and amounts under review. Search by name or exact
   member code across five batches at a time. Use **Older** for earlier uploads.

Both types of message are drafts. **Copy message** copies the text.
**Open WhatsApp** passes the draft to WhatsApp, where you choose the recipient
and decide whether to send. Check the text and recipient first.

## How it works

1. **Possible matches.** For each transfer, the sets of household members whose
   dues add up to the amount. The reference text narrows the list: a member code
   or full name points at one member, a surname at a few, a blank at anyone who
   fits. The sender's name is never used to decide, because a parent or partner
   often pays.
2. **Groups.** Transfers that compete for the same members are solved together.
3. **Every valid ledger.** For each group the engine lists every valid matching,
   or, when there are too many to list, proves each fact one at a time.
4. **The question.** The transfer whose worst-case answer settles the most
   undecided members.

The engine is plain TypeScript in [`convex/matching.ts`](convex/matching.ts).
It runs inside the Convex mutation that stores an answer, so the answer and
everything that follows from it are saved together and every open browser
updates at once.

## What each part of the stack does

| Part | Job | Where |
|---|---|---|
| **Convex** | Database, live queries, and the solve itself inside the mutation. A version number on each batch stops a slow result overwriting a newer answer. | `convex/schema.ts`, `convex/solve.ts`, `convex/answers.ts` |
| Convex **Workflow** component | The durable cross-check: wait for answers to settle, run the second solver, store the result only if still current. | `convex/solve.ts` |
| Convex **Rate Limiter** component | Limits on demo starts, answers, uploads, sandbox runs and sheet writes. | `convex/solve.ts` |
| Convex **Static Hosting** component | Convex serves the built React app itself, so the whole product is one deployment. | `convex/convex.config.ts` |
| **Daytona** | A fresh sandbox per run for Google OR-Tools CP-SAT, an independent exact solver. It re-proves every label and finds the valid ledger that differs most from Ledger A. It is sent member indexes only: no names, no amounts. | `convex/daytona.ts` |
| **Composio** | Creates a spreadsheet for a group or uses an existing one. Each report gets a new tab. Composio holds the Google sign-in. | `convex/sheets.ts` |
| **WorkOS** | Sign-in for treasurers, and one organisation per group. | `convex/auth.config.ts`, `convex/orgs.ts`, `src/lib/session.tsx` |
| **Sentry** | Errors and timings for the outside calls, and an alert if the two solvers ever disagree. | `convex/monitoring.ts`, `src/main.tsx` |

Every partner is optional at run time. With no keys set, the demo still works:
labels come from the built-in engine, the board says so, and reports download as CSV.

## Save group reports to Google Sheets

In **My groups**, choose **Connect Google** for your group. Finish signing in
with Google, return to the group and choose **I have connected**.

- **Create a sheet for me** creates a spreadsheet in your Google Drive with
  the group's name and links it to the group.
- **Use an existing sheet** lets you paste a link instead. Check who can
  view the file before you save it.

Each time you choose **Write report**, the app adds a numbered tab to the
same spreadsheet. Use **Google Sheets settings** to open it or change the
destination for future reports. Demo reports use a separate spreadsheet.

## Run it on your computer

Needs Node 22.12 or newer (built and tested on Node 26).

```bash
npm install
npx convex dev        # sync backend functions and watch for changes
npm run dev           # in a second terminal
```

Keep both terminals running. If you update the app while only Vite is
running, new buttons can call functions missing from the development
backend. Run `npx convex dev --once` to sync it once, then retry.

Sign-in is off until `VITE_WORKOS_CLIENT_ID` is set, so only the demo is
available. The Convex side needs `WORKOS_CLIENT_ID` to exist; for a local run
any placeholder will do:

```bash
npx convex env set WORKOS_CLIENT_ID client_placeholder
```

### Put it online

The web pages are served by Convex too, so there is one thing to deploy:

```bash
npx convex login      # first time only
npm run deploy        # builds, deploys the backend, uploads the pages
```

The app is then live at `https://<your-deployment>.convex.site`.

### Settings

Set on the Convex deployment with `npx convex env set NAME value`:

| Name | Needed for |
|---|---|
| `WORKOS_CLIENT_ID` | Sign-in (required by `convex/auth.config.ts`) |
| `WORKOS_API_KEY` | Creating a WorkOS organisation for each group |
| `DAYTONA_API_KEY` | The CP-SAT cross-check |
| `COMPOSIO_API_KEY` | Creating group spreadsheets and writing reports to Google Sheets |
| `DEMO_SHEET_ID`, `DEMO_SHEET_USER` | The sheet demo reports are written to |
| `SENTRY_DSN` | Error reports from Convex actions |

Set in `.env.local` for the browser: `VITE_CONVEX_URL` (written by
`npx convex dev`), `VITE_WORKOS_CLIENT_ID`, `VITE_SENTRY_DSN`.

What each key has to be allowed to do:

- **Daytona:** a key made in the Daytona dashboard with `write:sandboxes` and
  `delete:sandboxes`. Nothing else is used.
- **Composio:** the code runs three Google Sheets tools, reads tools and
  toolkits, and reads and creates auth configs and connected accounts. The
  Google account for demo reports is connected once through a Composio link,
  for the Composio user named in `DEMO_SHEET_USER` (`dues-detective-demo` if
  unset).
- **Sentry:** one project. The same address serves the Convex actions
  (`SENTRY_DSN`) and the browser (`VITE_SENTRY_DSN`).

## Tests

```bash
npm test
```

- `tests/matching.test.ts` checks the engine against a brute-force definition
  of each label on 400 random batches, in both of its modes.
- `tests/demo.test.ts` pins the demo story.
- `tests/confirmation.test.ts` checks match previews, note history and undo.
- `tests/payerQuestion.test.ts` checks what goes into payer questions.
- `tests/memberList.test.ts` checks that copied lists remain independent.
- `tests/collections.test.ts` checks access, history, balances and reminders,
  including shared transfers that must count only once.
- `tests/sheets.test.ts` uses an in-memory Convex backend and simulated
  Composio responses to check access, duplicate requests, recovery and report tabs.
- `tests/sheetSetup.test.ts` checks which failures should prompt a treasurer
  to look for a file in Drive before trying again.
- `tests/restore.test.ts` checks which pages can restore a session and how
  the app handles an interrupted sign-in.
- `tests/account.test.ts` checks initials and the header label for accounts
  with and without a display name.
- `tests/cpsat.test.ts` runs the **same CP-SAT script the sandbox gets** on your
  machine and checks it agrees with the engine on every fact. It needs a Python
  with OR-Tools and is skipped without one:

  ```bash
  ORTOOLS_PYTHON=/path/to/python npm test
  ```

## Your members' data

- The demo uses invented names. Each visitor gets a private copy, deleted after 24 hours.
- An uploaded batch is visible only to the signed-in treasurer who uploaded it, and can be deleted with everything attached to it.
- The sandbox never receives names, amounts or references.
- Error reports from the browser tell Sentry not to record the visitor's IP address.
- Member lists and bank rows are personal data. Remove account numbers before you upload.

## Limits

- One currency per batch, and amounts must match exactly. Bank fees taken out of a transfer are not handled.
- A transfer can cover several members only when they share a household in the member list.
- It reads CSV files. It does not read PDF statements.
- Limits per batch: 1,500 members and 2,500 transfers.
- The hosted app keeps sign-in tokens in memory. Reloading a private page can take you through WorkOS once to restore your session. The homepage and demo open without that trip. Your groups stay hidden until Convex confirms access.

Built for [Build Break](https://buildbreak.sh). See [`hackathon.md`](hackathon.md) for the build log.

## License

Licensed under the [MIT License](LICENSE).
