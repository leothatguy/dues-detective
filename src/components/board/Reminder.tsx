import { useRef, useState } from "react";
import { money } from "../../lib/format";
import { reminderMessage } from "../../lib/reminders";
import { Button } from "../ui";
import { MessageDraft } from "./MessageDraft";
import { type MemberRow, useBoard } from "./context";

export function Reminder({ member, balance, showName, onPay }: { member: MemberRow; balance: number; showName?: boolean; onPay?: () => void }) {
  const { data, busy } = useBoard();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={trigger} className="col-span-full flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0">
          {showName && <strong className="block font-semibold">{member.name}</strong>}
          <span className="font-medium text-brick"><span className="num">{money(balance)}</span> outstanding</span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {onPay && <Button size="sm" disabled={busy} aria-label={`Record payment for ${member.name}`} aria-haspopup="dialog" onClick={onPay}>Record payment</Button>}
          <Button size="sm" kind={onPay ? "link" : "quiet"} aria-label={`Draft reminder for ${member.name}`} aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}>Draft reminder</Button>
        </div>
      </div>
      {open && !busy && (
        <MessageDraft title={`Reminder for ${member.name}`}
          message={reminderMessage(data.orgName, data.batch.period, member.name, member.due, balance,
            member.carried ? { amount: member.carried, from: data.batch.carriedFrom } : undefined)}
          onClose={() => { setOpen(false); trigger.current?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus(); }} />
      )}
    </>
  );
}
