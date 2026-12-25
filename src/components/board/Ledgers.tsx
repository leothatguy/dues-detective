import { money, plural, shortDate } from "../../lib/format";
import { STATUS } from "../../lib/labels";
import { type TransferRow, useBoard, who } from "./context";
import "./Registers.css";

/** Keep the reference fixed and compare both allocations on the same line. */
export function Ledgers() {
  const { data } = useBoard();
  const { batch, transfers, members } = data;
  const rows = transfers.filter(({ mark }) =>
    mark && mark.ledgerA != null && mark.ledgerB != null && mark.ledgerA !== mark.ledgerB,
  );
  const moved = members.filter((m) => m.mark && m.mark.ledgerA !== m.mark.ledgerB);
  const balance = (side: "ledgerA" | "ledgerB") => moved.reduce((sum, m) =>
    sum + (m.mark?.[side] === "unpaid" ? m.due : 0), 0);
  const agreed = !(data.run?.batchVersion === batch.version && data.run.status === "disagreed");
  const sameBalance = agreed && moved.length > 0 && moved.every((m) => m.mark?.checked &&
    m.mark.ledgerA !== "partPaid" && m.mark.ledgerB !== "partPaid") && balance("ledgerA") === balance("ledgerB");
  const first = rows.find((t) => t._id === batch.question?.transferId) ?? rows[0];
  const group = first?.mark?.group;
  const linked = rows.filter((t) => t !== first && group != null && t.mark?.group === group);
  const other = rows.filter((t) => t !== first && (group == null || t.mark?.group !== group));
  const unmatched = transfers.filter((t) => t.mark?.label === "fitsNoOne").length;
  const conflicts = transfers.filter((t) => t.mark?.label === "conflict").length;
  const incomplete = !batch.complete || transfers.some((t) => !t.mark?.checked);
  const unresolved = members.some((m) => m.mark?.label === "depends");

  return (
    <div className="records space-y-5">
      <header>
        <h3 className="text-2xl font-semibold tracking-tight">
          {moved.length ? "Who it changes" : first ? "Same people, different transfers" : "No differences to compare"}
        </h3>
        <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-soft">
          {sameBalance
            ? `Among these ${moved.length} members, ${money(balance("ledgerA"))} is still due in both ledgers. Who owes it changes.`
            : moved.length
            ? `These two ledgers differ on ${plural(moved.length, "member")}. Compare who would still owe dues after counting the other transfers.`
            : first
              ? "The transfers below go to different members, but each member’s payment status stays the same in these two ledgers."
              : unresolved || incomplete
                ? "Some payments are still uncertain. Review the open questions before following up."
                : "There are no alternative allocations to show for the matched transfers."}
        </p>
      </header>
      {(incomplete || unmatched > 0 || conflicts > 0) && (
        <div className="space-y-1 border-l-2 border-amber pl-3 text-sm text-soft">
          {incomplete && <p>The check is incomplete. There may be other ways to match these payments.</p>}
          {unmatched > 0 && <p>{plural(unmatched, "transfer")} {unmatched === 1 ? "fits" : "fit"} no one and {unmatched === 1 ? "is" : "are"} outside this comparison.</p>}
          {conflicts > 0 && <p>Review {plural(conflicts, "conflicting transfer")} in Transfers.</p>}
        </div>
      )}
      {first && <LedgerLine transfer={first} featured />}
      {moved.length > 0 && (
        <table className="records-table">
          <caption className="sr-only">Members whose payment status differs between the two ledgers</caption>
          <thead>
            <tr>
              <th scope="col">Member</th>
              <th scope="col">Ledger A</th>
              <th scope="col">Ledger B</th>
            </tr>
          </thead>
          <tbody>
            {moved.map((m) => (
              <tr key={m._id}>
                <th scope="row">
                  <span className="font-medium">{m.name}</span>
                  <span className="num block text-xs text-soft">{money(m.due)} due</span>
                </th>
                {[m.mark!.ledgerA, m.mark!.ledgerB].map((status, index) => (
                  <td key={index}>
                    <span className="compact-ledger-label" aria-hidden="true">Ledger {index ? "B" : "A"}</span>
                    <span className="records-status" data-tone={status === "paid" ? "pine" : status === "partPaid" ? "amber" : "brick"}>
                      {STATUS[status]}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!!linked.length && <Differences rows={linked} title="Linked transfers" />}
      {!!other.length && <Differences rows={other} title="Other differences" />}
    </div>
  );
}

function Differences({ rows, title }: { rows: TransferRow[]; title: string }) {
  return (
    <section>
      <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      {rows.every((t) => t.mark?.label === "doesNotMatter" && t.mark.checked) && (
        <p className="text-sm text-soft">These transfers can switch places without changing who paid.</p>
      )}
      <ul className="mt-3 divide-y divide-rule border-y border-rule-strong">
        {rows.map((t) => <li key={t._id}><LedgerLine transfer={t} /></li>)}
      </ul>
    </section>
  );
}

function LedgerLine({ transfer, featured = false }: { transfer: TransferRow; featured?: boolean }) {
  const ctx = useBoard();
  const { date, reference, amount, mark } = transfer;
  if (!mark || mark.ledgerA == null || mark.ledgerB == null) return null;

  return (
    <div className={featured ? "records-pair records-featured" : "records-pair"}>
      <div className="records-reference">
        <span className="num font-medium">{reference || "No reference"}</span>
        <span className="text-xs">{shortDate(date)}</span>
        <span className="num ml-auto font-medium">{money(amount)}</span>
      </div>
      <div className="records-allocations">
        {[mark.ledgerA, mark.ledgerB].map((index, side) => {
          const option = mark.options[index];
          const people = option?.memberIds.map((id) => ctx.member.get(id));
          const household = people?.[0]?.household;
          return (
            <div key={side}>
              <p className="text-xs font-medium text-soft">Ledger {side ? "B" : "A"}</p>
              <p className="mt-1 font-medium">{option ? who(ctx, option.memberIds, option.part) : "Unknown"}</p>
              {featured && household && people?.every((m) => m?.household === household) && (
                <p className="mt-1 text-sm text-soft">{household}</p>
              )}
              {featured && people && people.length > 1 && (
                <p className="num mt-2 text-xs text-action">
                  {people.map((m) => m ? money(m.due) : "?").join(" + ")} due
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
