import { ago, money, shortDate } from "../../lib/format";
import { Button } from "../ui";
import { useBoard, who } from "./context";

/** Every answer, who gave it and when. Undone answers stay on the list. */
export function Activity() {
  const ctx = useBoard();
  const { data } = ctx;
  if (!data.answers.length) {
    return <p className="px-1 py-10 text-center text-sm text-soft">No answers yet. Each one will be listed here with who gave it and when.</p>;
  }
  return (
    <ol className="divide-y divide-rule px-1 py-2">
      {data.answers.map((a) => {
        const t = ctx.transfer.get(a.transferId);
        const undone = a.undoneAt !== undefined;
        return (
          <li key={a._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
            <span className={`flex-1 ${undone ? "text-faint line-through" : ""}`}>
              <strong className="font-medium">{a.byName}</strong>{" "}
              {a.kind === "confirm" ? "said" : a.kind === "ruleOut" ? "ruled out" : "marked as not dues"}{" "}
              {t && <>the <span className="num">{money(t.amount)}</span> on {shortDate(t.date)} <span className="num text-soft">{t.reference}</span></>}
              {a.kind === "confirm" && <> is for <strong className="font-medium">{who(ctx, a.memberIds)}</strong></>}
              {a.kind === "ruleOut" && <> for <strong className="font-medium">{who(ctx, a.memberIds)}</strong></>}
              {a.note && <span className="block text-xs text-soft">Note: {a.note}</span>}
            </span>
            <span className="text-xs text-faint">{undone ? "undone" : ago(a._creationTime)}</span>
            {!undone && <Button size="sm" disabled={ctx.busy} onClick={() => void ctx.undo(a._id)}>Undo</Button>}
          </li>
        );
      })}
    </ol>
  );
}
