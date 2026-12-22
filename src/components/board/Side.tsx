import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { plural } from "../../lib/format";
import { Card, Switch } from "../ui";
import { useBoard } from "./context";

/** The two assumptions that are the treasurer's call, and what the second solver said. */
export function Side() {
  const { data, token, busy } = useBoard();
  const set = useMutation(api.batches.setAssumptions);
  const a = data.batch.assumptions;
  const change = (patch: Partial<typeof a>) => void set({ batchId: data.batch._id, demoToken: token, assumptions: { ...a, ...patch } });

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-faint">Your assumptions</h3>
        <div className="mt-3 space-y-4">
          <Switch
            on={a.everyTransferIsDues} disabled={busy} onChange={(v) => change({ everyTransferIsDues: v })}
            label="Every transfer is a dues payment"
            help="Untick if the account also takes other money. A transfer with no usable reference then stops being placed by elimination."
          />
          <Switch
            on={a.paidInFull} disabled={busy} onChange={(v) => change({ paidInFull: v })}
            label="Amounts are paid in full"
            help="Untick to allow part payments. A short payment can then be matched, and blank ones get harder to place."
          />
        </div>
      </Card>
      <Check />
      <Card className="p-5 text-xs leading-5 text-soft">
        <h3 className="font-semibold uppercase tracking-wider text-faint">Rules it keeps</h3>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>A member is paid at most once in the period.</li>
          <li>One transfer may cover several members of one household.</li>
          <li>The reference is evidence. The sender's name is only a hint, because a parent or partner often pays.</li>
          <li>Nobody is marked paid by a guess.</li>
        </ul>
      </Card>
    </div>
  );
}

function Check() {
  const { data } = useBoard();
  const run = data.run;
  const current = run && run.batchVersion === data.batch.version;
  let tone = "border-rule", title = "Checked by the built-in engine", body = "Every valid matching was examined inside the same transaction as your last answer.";
  if (run && current && run.status === "agreed") {
    tone = "border-pine/30 bg-pine-soft/40";
    title = "Cross-checked by a second solver";
    body = `CP-SAT re-proved every label in a fresh Daytona sandbox: ${plural(run.checks ?? 0, "check")} in ${((run.ms ?? 0) / 1000).toFixed(1)} s. Both agree.`;
  } else if (run && current && run.status === "disagreed") {
    tone = "border-brick/40 bg-brick-soft/50";
    title = "The two solvers disagree";
    body = "This has been reported. Treat the labels in the affected group as unclear until it is resolved.";
  } else if (run && run.status === "running") {
    tone = "border-amber/30 bg-amber-soft/40";
    title = "Second solver is checking…";
    body = "CP-SAT is re-proving the labels in a Daytona sandbox. The board is already usable.";
  } else if (run && current && run.status === "failed") {
    title = "Second solver did not answer";
    body = "The built-in check still stands. The sandbox run failed and has been reported.";
  } else if (run && run.status === "skipped") {
    body = run.detail ?? body;
  } else if (!data.batch.complete) {
    tone = "border-amber/30 bg-amber-soft/40";
    title = "One group is too large to check in full here";
    body = "It is treated as unclear until the second solver reports.";
  }
  return (
    <Card className={`p-5 ${tone}`}>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 text-xs leading-5 text-soft">{body}</p>
      {data.batch.ledgers !== undefined && data.batch.ledgers > 1 && (
        <p className="mt-2 text-xs text-soft">
          {data.batch.question
            ? <>The largest unclear group can balance in <span className="num text-ink">{data.batch.ledgers}</span> ways.</>
            : <>One group can still balance in <span className="num text-ink">{data.batch.ledgers}</span> ways, but the same members are paid in each, so there is nothing to ask.</>}
        </p>
      )}
    </Card>
  );
}
