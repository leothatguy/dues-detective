import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { keyHash, newKey } from "../../../shared/payerLink";
import { payerQuestion } from "../../lib/payerQuestion";
import { useExpiry } from "../../lib/useExpiry";
import { Button, ButtonRow } from "../ui";
import { MessageDraft } from "./MessageDraft";
import { useBoard, type TransferRow } from "./context";

type Props = {
  transfer: TransferRow;
  asking: boolean;
  onClose: () => void;
  onAddNote?: (note: string) => void;
};

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Only the creating view has the original link. The subscription can
 * show a response or revoke a request from any authorized treasurer tab. */
export function PayerRequest({ transfer, asking, onClose, onAddNote }: Props) {
  const { data, token, busy } = useBoard();
  const { batch } = data;
  const owner = { batchId: batch._id, demoToken: token, transferId: transfer._id };
  const current = useQuery(api.transferRequests.current, owner);
  const create = useMutation(api.transferRequests.create);
  const revoke = useMutation(api.transferRequests.revoke);
  const [issued, setIssued] = useState<{ id: string; url: string }>();
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [manual, setManual] = useState(false);
  const expired = useExpiry(current?.expiresAt);
  const stale = current && batch.version !== current.batchVersion;
  const active = current && !stale && !expired && !current.reply;
  const url = active && issued?.id === current._id ? issued.url : undefined;
  const locked = working || busy || current === undefined;

  const update = async (cancel = false) => {
    if (locked) return;
    setWorking(true);
    setFeedback("");
    setManual(false);
    try {
      if (cancel && current) {
        await revoke({ ...owner, requestId: current._id });
        setIssued(undefined);
      } else {
        const key = newKey();
        const id = await create({ ...owner, batchVersion: batch.version, hash: await keyHash(key), replace: current?._id });
        setIssued({ id, url: location.origin + "/reply#" + id + "." + key });
      }
    } catch {
      setFeedback("Couldn’t update the link. Check the latest request and try again.");
    } finally {
      setWorking(false);
    }
  };

  const copy = async (message: string) => {
    setFeedback("");
    try {
      await navigator.clipboard.writeText(message);
      setFeedback("Question and private link copied.");
    } catch {
      setManual(true);
    }
  };

  const received = current?.reply && (
    <div role="status" className="mt-3 rounded-xl border border-rule bg-mist p-4 text-sm [overflow-wrap:anywhere]">
      <p className="kicker">{stale ? `Earlier reply · Version ${current.batchVersion}` : "Reply received"} · Unverified</p>
      <blockquote className="my-2 text-base font-medium"><bdi>{current.reply}</bdi></blockquote>
      <p className="text-soft">{stale
        ? "This period has changed since this reply. Check the current payment before acting."
        : "Anyone with the link could reply. Verify the details, then choose a match above and confirm it yourself."}</p>
      {onAddNote && !stale && (
        <Button className="mt-2" size="sm" disabled={busy} onClick={() => onAddNote("Unverified payer reply · " + current.reply)}>
          Add reply to note
        </Button>
      )}
    </div>
  );

  return (
    <>
      {received}
      {active && !asking && <p className="mt-1 text-sm text-soft">Waiting for a reply. Open Ask the payer to manage the link.</p>}
      {asking && (
        <MessageDraft title="Ask the payer" message={payerQuestion(data.orgName, batch.period, transfer)} onClose={onClose}
          extra={current?.reply && !stale ? undefined : (text) => {
            const full = url ? text.trim() + "\n\nReply privately here\n" + url : "";
            return (
              <div className="mt-4 border-t border-rule pt-4">
                <h4 className="font-semibold">{active ? "Waiting for a reply" : "Get a private reply here"}</h4>
                <p className="mt-1 text-soft">{active
                  ? `One reply, no account needed. Expires ${when.format(current.expiresAt)} or when the period changes.`
                  : "Share a one-use link directly with the payer. Their reply appears here for you to check. No sign-in needed."}</p>
                {active && !url && <p className="mt-2">The link is open. To copy it again, replace it. The old link will close.</p>}
                {current && !active && <p className="mt-2 text-amber">{current.reply
                  ? "Creating a new link will replace the earlier reply."
                  : stale ? "The period changed and the old link closed." : "The previous link expired."}</p>}
                <ButtonRow className="mt-3">
                  {url ? (
                    <>
                      <Button size="sm" kind="primary" disabled={locked || !text.trim()} onClick={() => void copy(full)}>Copy with link</Button>
                      {data.isDemo && <Button size="sm" disabled={locked} onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
                        Try as payer <span aria-hidden="true">↗</span>
                      </Button>}
                    </>
                  ) : (
                    <Button size="sm" disabled={locked} onClick={() => void update()}>
                      {active ? "Replace link" : "Create reply link"}
                    </Button>
                  )}
                  {active && <Button kind="danger" size="sm" disabled={locked} onClick={() => void update(true)}>Revoke link</Button>}
                </ButtonRow>
                {url && <p className="mt-2 text-xs text-soft">Use <strong>Copy with link</strong> to include the private link. Share it with one person.</p>}
                {url && data.isDemo && transfer.reference === "GARCIA" && (
                  <p className="mt-2 text-action">Try replying “For the Mill Road family” in the other tab. Then come back to review it.</p>
                )}
                {url && manual && <textarea className="mt-2 w-full border border-rule p-2" autoFocus readOnly rows={5} value={full}
                  aria-label="Copy this question and link" onFocus={(e) => e.target.select()} />}
                <p role="status" className="mt-2 text-action empty:hidden">{feedback}</p>
              </div>
            );
          }} />
      )}
    </>
  );
}
