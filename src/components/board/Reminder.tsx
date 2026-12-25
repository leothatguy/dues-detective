import { useRef, useState } from "react";
import { money } from "../../lib/format";
import { reminderMessage } from "../../lib/reminders";
import { Button } from "../ui";
import { MessageDraft } from "./MessageDraft";
import { type MemberRow, useBoard } from "./context";

export function Reminder({ member, balance, showName }: { member: MemberRow; balance: number; showName?: boolean }) {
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
        <Button size="sm" aria-label={`Draft reminder for ${member.name}`} aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}>Draft reminder</Button>
      </div>
      {open && !busy && (
        <MessageDraft title={`Reminder for ${member.name}`}
          message={reminderMessage(data.orgName, data.batch.period, member.name, member.due, balance)}
          onClose={() => { setOpen(false); trigger.current?.querySelector("button")?.focus(); }} />
      )}
    </>
  );
}
