import type { FunctionReturnType } from "convex/server";
import { createContext, useContext } from "react";
import type { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { reportSnapshot } from "../../../shared/collections";
import { listNames } from "../../lib/format";

export type BoardData = NonNullable<FunctionReturnType<typeof api.batches.board>>;
export type TransferRow = BoardData["transfers"][number];
export type MemberRow = BoardData["members"][number];
export type AnswerKind = "confirm" | "ruleOut" | "notDues";

export type BoardContext = {
  data: BoardData;
  statement: ReturnType<typeof reportSnapshot>;
  token: string | undefined;
  member: Map<Id<"members">, MemberRow>;
  transfer: Map<Id<"transfers">, TransferRow>;
  busy: boolean;
  /** A report or an edit must finish before another change can begin. */
  withWrite: (work: () => Promise<void>) => Promise<void>;
  /** Store an answer. The board re-labels in the same transaction. */
  answer: (transferId: Id<"transfers">, kind: AnswerKind, memberIds: Id<"members">[], note?: string) => Promise<void>;
  undo: (answerId: Id<"answers">) => Promise<void>;
};

export const Board = createContext<BoardContext | null>(null);
export function useBoard(): BoardContext {
  const value = useContext(Board);
  if (!value) throw new Error("useBoard outside a board");
  return value;
}

/** "Diego Garcia and Leo Garcia", "Priya Patel (part payment)" or "Not dues". */
export function who(ctx: BoardContext, memberIds: Id<"members">[], part = false): string {
  if (!memberIds.length) return "Not dues";
  return listNames(memberIds.map((id) => ctx.member.get(id)?.name ?? "Unknown member")) + (part ? " (part payment)" : "");
}

export function openOptions(t: TransferRow) {
  return (t.mark?.options ?? []).filter((o) => o.possible !== false);
}
