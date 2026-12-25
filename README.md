# Dues Detective

[Try the live demo](https://kindhearted-bullfrog-31.convex.site/demo) · [Try the seven-person challenge](https://kindhearted-bullfrog-31.convex.site/challenge) · [Watch the 49-second walkthrough](https://kindhearted-bullfrog-31.convex.site/watch.html) · [Build log](hackathon.md)

A club treasurer sees **GARCIA 105.00** on the bank statement. Two families
owe that amount. After counting the other payments, the books still show
70.00 outstanding whichever family made the transfer. **Who gets the reminder?**

| If the transfer covers | Dues that fit | Who still owes money |
|---|---|---|
| Mill Road | 35 + 35 + 35 | Diego Garcia owes 70.00 |
| Elm Street | 70 + 35 | Sofia and Mateo Garcia each owe 35.00 |

Dues Detective checks transfers together, shows the alternatives that
change who paid and asks the treasurer for the missing evidence. It connects
to no bank and moves no money.

## Try it in a minute

The demo gives you a private copy of a fictional club with 63 members and
42 transfers. You can start without signing in.

1. Choose **Compare ledgers** to see how the three members' statuses differ.
   **Back to matches** returns to your decision.
2. Open **Read sample reply**. Choose **Garcia (Mill Road)** and press
   **Review** for a preview. **Confirm** saves it.
3. Watch the number of transfers needing a question fall from **4 to 0**.
   The answer also places LEO, NOVAK and MAYA. Open **Draft reminder** under
   Diego Garcia to see his 70.00 balance. Close it and press **Undo**. Try Elm
   Street to see separate 35.00 drafts for Sofia and Mateo instead.
4. Check **Report**. Priya's separate 40.00 transfer falls short of her
   70.00 dues. Her status stays undecided and she has no reminder draft.

On a phone, the check status appears beside **Batch details**. Open it for
the independent solver’s explanation and the assumptions behind each match.

To try the live reply instead of the sample, open **Ask the payer**, choose
**Create reply link**, then **Try as payer**. In the new tab, reply with
“The three Garcias on Mill Road.” The message appears in the original tab.
Check the details before confirming. **Why this reminder?** shows the linked
transfers after a refresh. **Activity** can replay a saved decision, including
an earlier version. Older answers without saved evidence keep their notes.

## When a family pays in stages

[Try the seven-person challenge](https://kindhearted-bullfrog-31.convex.site/challenge)
without an account. Seven Okoros owe 35.00 each. Ada pays first, leaving 210.00.
A later transfer for 105.00 marked OKORO could cover **20 different trios**
among the other six. The treasurer needs the names before sending reminders.
Confirm Ben, Chidi and Dara and the remaining 105.00 belongs to Emeka, Fola
and Grace. Try counting Ada twice to see the conflict.

## Work through a dues period

1. In **My groups**, choose **New batch**. Upload a member CSV or choose
   **Reuse member list** from an earlier batch in that group. Upload a bank
   CSV or select **No payments yet**. Each batch has its own copy of the list.
2. Open the period the dues belong to. Use **Add members** for a new family
   or a new member of an existing household. Enter the dues each person owes
   for this period. A later batch can reuse the updated list.
3. Choose **Add payment** for each transfer, including one that arrives after
   the period ends. Select the people it covers if you know them, or leave the
   choice open for review. An identical bank row needs explicit confirmation
   that it represents a different payment.
4. Use **Members** to filter by household and see verified balances. The
   **Reminders** filter lists people with an amount the treasurer can confirm.
   Select **Draft reminder** to review the amount and edit the message.
5. The group **Dashboard** shows collections and amounts under review. Search
   for a name or member code across five batches at a time. Choose **Older**
   for earlier uploads.

For one member paying in instalments, confirm each payment for that person.
The app adds the amounts and retains the original bank rows. A family payment
entered against several people must cover their full dues. If a shared part
payment has no verified split, individual balances stay blank. An unidentified
unmatched transfer equal to a remaining instalment also holds the reminder.

### Ask the payer privately

In **Review** or **Transfers**, choose **Ask the payer** and edit the question.
**Create reply link** and **Copy with link** let you share a private link
directly with one payer. Anyone with the link can reply once without signing
in. The reply page reveals no roster or bank data. The link closes on the
first reply, after 24 hours, when revoked or when the batch changes, whichever
comes first. A demo link also ends when the demo expires.

A reply is unverified. Check it and choose the match yourself. **Add reply to
note** saves the text with your decision when you confirm. Notes stay out of
reports and messages. Ordinary **Copy message** and **Open WhatsApp** use the
draft text alone. You decide who receives it and whether to send it.

### Download CSV files later

Open **Report** in the original batch. **Download current data** works
without Google Sheets or a saved report.

- **Balances CSV** shows each member’s dues, amount paid, remaining balance
  and status. Blank amounts need review. A verified zero appears as 0.00.
- **Member list CSV** contains codes, names, households and dues.
- **Bank rows CSV** contains dates, amounts, senders and references. These
  last two files use the columns needed to upload the data again.

Choose **Write report** to save a numbered snapshot of member statuses and
reasons. Return to **Saved reports** to download that version after a later
payment, new member or correction. Choose **Load older reports** for earlier
versions. Use a signed-in group for records you need beyond the demo’s 24 hours.

## How it works

1. **Find possible matches.** The reference, amounts due and household
   memberships narrow the options. Sender names help order suggestions.
2. **Check linked transfers together.** A member can receive credit once per
   batch. Confirmed instalments for one person form a single credit. A
   confirmed match can therefore settle several other transfers.
3. **Separate certainties from open questions.** A placement is certain when
   every valid allocation under the selected rules gives that transfer to the
   same members. Some transfers can switch places without affecting who paid.
   If the search budget runs out, unresolved facts stay open.
4. **Choose a useful question.** For each question the engine can verify,
   it measures how many member statuses each possible answer would settle.
   It prioritises the highest guaranteed gain.

The engine is plain TypeScript in [`convex/matching.ts`](convex/matching.ts).
It runs inside the Convex mutation that stores an answer, so the answer and
everything that follows from it are saved together and every open browser
updates at once.

## What each part of the stack does

| Part | Job | Where |
|---|---|---|
| **Convex** | Database, live queries, and the solve itself inside the mutation. A version number on each batch stops a slow result overwriting a newer answer. | `convex/schema.ts`, `convex/solve.ts`, `convex/answers.ts` |
| Convex **Workflow** component | The durable cross-check: wait for answers to settle, run the second solver, store the result only if still current. | `convex/solve.ts` |
| Convex **Rate Limiter** component | Limits on demo starts, answers, reply links, uploads, sandbox runs and sheet writes. | `convex/solve.ts` |
| Convex **Static Hosting** component | Convex serves the built React app itself, so the whole product is one deployment. | `convex/convex.config.ts` |
| **Daytona** | Google OR-Tools CP-SAT checks competing allocations independently in a sandbox. It receives indexed options without names, references or amounts. A disagreement blocks new reports and reminders. | `convex/daytona.ts` |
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
npm run dev -- --port 5199 --strictPort  # in a second terminal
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

If you enable WorkOS in your own deployment, replace the hosted origins and
redirect URLs in [convex.json](convex.json) with yours. Local sign-in returns
to `http://localhost:5199/groups`.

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
- `tests/confirmation.test.ts` checks match previews, the demo reply, note history and undo.
- `tests/reportSafety.test.ts` checks the reminder recipients for each family,
  stale and disputed checks, short transfers and frozen reports.
- `tests/payerQuestion.test.ts` and `tests/transferRequests.test.ts` cover private
  questions, link expiry, revocation and one-use replies.
- `tests/periodChanges.test.ts`, `tests/challenge.test.ts` and
  `tests/households.test.ts` cover late arrivals, instalments and family totals.
- `tests/exportRows.test.ts` and `tests/reportHistory.test.ts` check current
  downloads and access to older snapshots.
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
- Automatic group matches use only members of one household. A treasurer can select other combinations manually.
- It reads CSV files. It does not read PDF statements.
- Each batch supports up to 1,500 members, 2,500 transfers and 2,500 recorded decisions.
- The hosted app keeps sign-in tokens in memory. Reloading a private page can take you through WorkOS once to restore your session. The homepage and demo open without that trip. Your groups stay hidden until Convex confirms access.

Built for [Build Break](https://buildbreak.sh). See [`hackathon.md`](hackathon.md) for the build log.

## License

Licensed under the [MIT License](LICENSE).
