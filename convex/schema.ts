/**
 * Dues Detective data model.
 *
 * A treasurer loads a member list (roster) and one period of bank transfers
 * (batch). The matching engine in ./matching.ts labels every transfer and
 * member by looking at every valid way to match the whole batch. New payments,
 * members and decisions all raise `batches.version` in the
 * same transaction, and a solver result is stored only if its version still
 * matches, so a slow sandbox run can never overwrite a newer answer.
 */
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** A batch never holds more rows than this, so every per-batch read is bounded. */
export const MAX_ROWS = 2500;

export const vAssumptions = v.object({
  everyTransferIsDues: v.boolean(), // off: a transfer with no usable reference may be other money
  paidInFull: v.boolean(), // off: a transfer may be a part payment
  tolerance: v.optional(v.number()), // minor units an amount may differ from the dues (bank fee, rounding)
});
export const vTransferLabel = v.union(
  v.literal("placed"), // same member(s) in every valid ledger
  v.literal("doesNotMatter"), // ledgers differ, but the same people are paid either way
  v.literal("needsQuestion"), // the answer changes who is marked paid
  v.literal("notDues"),
  v.literal("fitsNoOne"),
  v.literal("conflict"), // more payments than people who could have made them
);
export const vMemberLabel = v.union(
  v.literal("paid"), v.literal("partPaid"), v.literal("unpaid"), v.literal("depends"), v.literal("conflict"),
);
export const vStatus = v.union(v.literal("paid"), v.literal("partPaid"), v.literal("unpaid"));
export const vAnswerKind = v.union(v.literal("confirm"), v.literal("ruleOut"), v.literal("notDues"));
const vOption = v.object({
  memberIds: v.array(v.id("members")), part: v.boolean(), settles: v.number(),
  near: v.optional(v.number()), // dues minus amount, when the match relies on the allowed difference
});

export default defineSchema({
  // One group (club, cooperative, association). WorkOS holds the matching organisation.
  orgs: defineTable({
    name: v.string(),
    ownerSubject: v.string(), // WorkOS user id from the session token
    ownerName: v.string(),
    workosOrgId: v.optional(v.string()),
    sheetId: v.optional(v.string()), // Google Sheet that receives report tabs, via Composio
    sheetConnected: v.optional(v.boolean()),
    sheetCreationStartedAt: v.optional(v.number()),
  }).index("by_owner", ["ownerSubject"]),

  // Treasurers the owner invited to work on a group's dues. WorkOS holds the matching membership.
  treasurers: defineTable({
    orgId: v.id("orgs"),
    subject: v.string(), // WorkOS user id
    name: v.string(),
  }).index("by_org", ["orgId", "subject"]).index("by_subject", ["subject"]),
  // A one-use link the owner shares. Only the digest of its key is stored.
  invites: defineTable({ orgId: v.id("orgs"), keyHash: v.string(), expiresAt: v.number() }).index("by_org", ["orgId"]),

  // A visitor's private copy of the demo batch. Swept by a cron after 24 hours.
  demoSessions: defineTable({ token: v.string(), expiresAt: v.number() })
    .index("by_token", ["token"])
    .index("by_expiry", ["expiresAt"]),

  // A versioned snapshot of the member list.
  rosters: defineTable({
    orgId: v.optional(v.id("orgs")),
    demoSessionId: v.optional(v.id("demoSessions")),
    source: v.union(v.literal("demo"), v.literal("csv"), v.literal("sheet")),
    memberCount: v.number(),
  }).index("by_org", ["orgId"]),
  members: defineTable({
    rosterId: v.id("rosters"),
    code: v.string(),
    name: v.string(),
    household: v.string(),
    due: v.number(), // minor units (cents, kobo, pence)
    carried: v.optional(v.number()), // the part of `due` brought forward from an earlier period
  }).index("by_roster", ["rosterId"]),

  batches: defineTable({
    orgId: v.optional(v.id("orgs")),
    demoSessionId: v.optional(v.id("demoSessions")),
    rosterId: v.id("rosters"),
    name: v.string(),
    period: v.string(),
    periodKey: v.optional(v.string()),
    carriedFrom: v.optional(v.string()), // the period whose unpaid balances were added to these dues
    assumptions: vAssumptions,
    version: v.number(), // raised with every answer and every switch
    solvedVersion: v.number(), // the version the labels on screen belong to
    unclearAtStart: v.number(), // transfers that needed a question before any answer
    question: v.optional(v.object({
      transferId: v.id("transfers"), settlesAtLeast: v.number(), unclearTransfers: v.number(),
      exact: v.boolean(), options: v.array(vOption),
    })),
    ledgers: v.optional(v.number()), // valid ledgers in the largest unclear group, if countable
    complete: v.boolean(), // false when a group was too large for the in-transaction check
  }).index("by_org", ["orgId"]).index("by_period", ["orgId", "periodKey"]).index("by_demo", ["demoSessionId"]),
  transfers: defineTable({
    batchId: v.id("batches"),
    row: v.number(),
    date: v.string(),
    amount: v.number(),
    sender: v.string(),
    reference: v.string(),
    manual: v.optional(v.boolean()), // recorded by hand, so a later bank file may repeat it
  }).index("by_batch", ["batchId", "row"]),

  // Current label of each transfer, with every possible match and whether any valid ledger uses it.
  transferLabels: defineTable({
    batchId: v.id("batches"),
    transferId: v.id("transfers"),
    label: vTransferLabel,
    evidence: v.string(),
    why: v.string(),
    group: v.optional(v.number()),
    checked: v.boolean(),
    options: v.array(v.object({
      memberIds: v.array(v.id("members")), part: v.boolean(), possible: v.union(v.boolean(), v.null()),
      near: v.optional(v.number()),
    })),
    optionCount: v.number(),
    ledgerA: v.optional(v.number()), // index into options
    ledgerB: v.optional(v.number()),
  }).index("by_batch", ["batchId"]),
  memberLabels: defineTable({
    batchId: v.id("batches"),
    memberId: v.id("members"),
    label: vMemberLabel,
    why: v.string(),
    paidBy: v.optional(v.id("transfers")),
    confirmedTotal: v.optional(v.number()), // one verified credit from multiple instalments
    checked: v.boolean(),
    ledgerA: vStatus,
    ledgerB: vStatus,
  }).index("by_batch", ["batchId"]),

  // What a person decided, who, and at which batch version. Undone answers stay for the activity log.
  answers: defineTable({
    batchId: v.id("batches"),
    transferId: v.id("transfers"),
    kind: vAnswerKind,
    memberIds: v.array(v.id("members")),
    note: v.optional(v.string()),
    by: v.string(),
    byName: v.string(),
    atVersion: v.number(),
    undoneAt: v.optional(v.number()),
    // Immutable decision evidence at atVersion. The batch already owns the
    // names and transfer details, so this only stores references and labels.
    explanation: v.optional(v.object({
      before: v.number(), after: v.number(), placed: v.number(), changed: v.number(),
      steps: v.array(v.object({
        transferId: v.id("transfers"), memberIds: v.array(v.id("members")),
        part: v.boolean(), excluded: v.optional(v.id("members")),
      })),
      changes: v.array(v.object({
        memberId: v.id("members"), from: vMemberLabel, to: vMemberLabel,
        balance: v.optional(v.number()),
      })),
    })),
  }).index("by_batch", ["batchId"]),

  // One private clarification per transfer. A reply cannot change a match.
  payerRequests: defineTable({
    batchId: v.id("batches"),
    transferId: v.id("transfers"),
    batchVersion: v.number(),
    expiresAt: v.number(),
    keyHash: v.optional(v.string()), // removed atomically on submission
    reply: v.optional(v.string()),
    repliedAt: v.optional(v.number()),
  }).index("by_batch", ["batchId", "transferId"]),

  // One row per CP-SAT cross-check in a Daytona sandbox.
  solverRuns: defineTable({
    batchId: v.id("batches"),
    batchVersion: v.number(),
    status: v.union(
      v.literal("running"), v.literal("agreed"), v.literal("disagreed"),
      v.literal("stale"), v.literal("skipped"), v.literal("failed"),
    ),
    ms: v.optional(v.number()),
    checks: v.optional(v.number()),
    farthest: v.optional(v.number()), // members that differ between the two most different ledgers
    detail: v.optional(v.string()),
  }).index("by_batch", ["batchId"]),

  // A frozen report with a number, so a later answer cannot change what was signed off.
  reports: defineTable({
    batchId: v.id("batches"),
    number: v.string(),
    batchVersion: v.number(),
    createdByName: v.string(),
    totals: v.object({ paid: v.number(), partPaid: v.number(), unpaid: v.number(), undecided: v.number(), collected: v.number() }),
    rows: v.array(v.object({
      code: v.string(), name: v.string(), household: v.string(), due: v.number(),
      status: v.string(), reason: v.string(),
    })),
    sheet: v.union(v.literal("none"), v.literal("writing"), v.literal("written"), v.literal("failed")),
    sheetUrl: v.optional(v.string()),
    sheetError: v.optional(v.string()),
  }).index("by_batch", ["batchId"]),
});

// What the workflow sends to the CP-SAT solver in the Daytona sandbox, and what comes back.
export const vGroup = v.object({
  conflict: v.boolean(),
  members: v.array(v.union(v.string(), v.null())), // the label the engine gave, null if it could not finish
  transfers: v.array(v.object({
    options: v.array(v.array(v.number())), // member indexes within the group; [] means "not dues"
    part: v.array(v.boolean()),
    expect: v.array(v.union(v.boolean(), v.null())), // does the engine say a valid ledger uses this option?
    a: v.number(), // the option Ledger A uses
  })),
});
export const vVerdict = v.object({
  ms: v.number(),
  checks: v.number(),
  disagreements: v.array(v.string()),
  groups: v.array(v.object({
    conflict: v.boolean(),
    possible: v.array(v.array(v.boolean())),
    labels: v.array(v.string()),
    b: v.array(v.number()), // the valid ledger that differs most from Ledger A
    differ: v.number(),
  })),
});
