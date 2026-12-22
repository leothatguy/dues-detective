import { useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { money, plural, shortDate } from "../../lib/format";
import { Button, Card } from "../ui";
import { useBoard, who } from "./context";
import { MemberPicker } from "./MemberPicker";

/** The one question worth asking next, chosen because its answer settles the most. */
export function Question() {
  const ctx = useBoard();
  const { data, busy } = ctx;
  const [picking, setPicking] = useState(false);
  const q = data.batch.question;
  const asked = data.answers.filter((a) => a.undoneAt === undefined).length;
  const unclear = data.transfers.filter((t) => t.mark?.label === "needsQuestion").length;
  const loose = data.transfers.filter((t) => t.mark?.label === "fitsNoOne" || t.mark?.label === "conflict").length;

  if (!q) {
    const start = data.batch.unclearAtStart;
    return (
      <Card className="rise border-pine/25 bg-pine-soft/50 p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-pine">Nothing left to ask</p>
        <h2 className="mt-1 font-display text-2xl leading-tight">
          {start > 0 && asked > 0
            ? `${plural(asked, "answer")} settled ${plural(start, "unclear transfer")}.`
            : "Every transfer is placed or does not matter."}
        </h2>
        <p className="mt-2 text-sm text-soft">
          {start > asked && asked > 0 && `Chasing them one at a time would have meant ${start} messages. `}
          {loose > 0
            ? `${plural(loose, "transfer")} still ${loose === 1 ? "fits" : "fit"} no one: open the Transfers tab to see why.`
            : "You can freeze a report now."}
        </p>
      </Card>
    );
  }

  const t = ctx.transfer.get(q.transferId);
  if (!t) return null;
  const pick = (memberIds: Id<"members">[]) => void ctx.answer(t._id, "confirm", memberIds);

  return (
    <Card className="rise border-amber/30 bg-amber-soft/40 p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wider text-amber">
        <span>Next question</span>
        <span className="font-normal normal-case tracking-normal text-soft">
          {plural(unclear, "transfer")} unclear{asked > 0 && ` · ${plural(asked, "answer")} given`}
        </span>
      </div>
      <h2 className="mt-2 font-display text-[1.7rem] leading-tight">
        Who is the <span className="num text-[1.5rem]">{money(t.amount)}</span> on {shortDate(t.date)} for?
      </h2>
      <p className="mt-1.5 text-sm text-soft">
        Reference <span className="num rounded bg-sheet px-1.5 py-0.5 text-ink">{t.reference || "(blank)"}</span>
        {t.sender && <> · sent by <span className="num">{t.sender}</span></>}
      </p>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
        {q.options.filter((o) => o.memberIds.length > 0).map((o) => (
          <button
            key={o.memberIds.join()} disabled={busy} onClick={() => pick(o.memberIds)}
            className="group rounded-xl border border-rule-strong bg-sheet p-4 text-left transition hover:border-pine hover:shadow-sm disabled:opacity-60"
          >
            <span className="block font-medium leading-snug">{who(ctx, o.memberIds, o.part)}</span>
            <span className="mt-1 block text-xs text-soft">
              {o.memberIds.map((id) => money(ctx.member.get(id)?.due ?? 0)).join(" + ")}
              {q.exact && o.settles > 0 && <span className="text-pine"> · settles {plural(o.settles, "member")}</span>}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => void ctx.answer(t._id, "notDues", [])}>It is not dues</Button>
        <Button size="sm" disabled={busy} onClick={() => setPicking((p) => !p)}>Someone else…</Button>
        {q.exact && q.settlesAtLeast > 0 && (
          <span className="text-xs text-soft">
            Whichever you pick, at least {plural(q.settlesAtLeast, "undecided member")} {q.settlesAtLeast === 1 ? "is" : "are"} settled.
          </span>
        )}
      </div>
      {picking && <MemberPicker onCancel={() => setPicking(false)} onPick={(ids) => { setPicking(false); pick(ids); }} amount={t.amount} />}
    </Card>
  );
}
