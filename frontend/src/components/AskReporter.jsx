import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { qaCanDev, qaCanTest } from "@/lib/constants";

/** Hanya untuk temuan pelapor eksternal yang belum ditutup, oleh dev atau tester. */
export const canAskReporter = (finding, role) =>
  finding.reported_by_role === "Eksternal" &&
  (qaCanDev(role) || qaCanTest(role)) &&
  !["OK", "Diluar Lingkup"].includes(finding.retest_status);

/** onAsk mengembalikan true bila terkirim; teks dipertahankan bila gagal. */
export default function AskReporter({ finding, onAsk, className }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    if (await onAsk(finding, text.trim())) setText("");
    setSending(false);
  };

  return (
    <section className={className}>
      <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
        Ask reporter
      </div>
      <Textarea
        rows={3}
        maxLength={1000}
        aria-label="Question for the reporter"
        placeholder="e.g. Please send a screenshot of the error message"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-2 flex justify-end">
        <Button size="sm" disabled={!text.trim() || sending} onClick={send}>
          {sending ? "Sending…" : "Send question"}
        </Button>
      </div>
    </section>
  );
}
