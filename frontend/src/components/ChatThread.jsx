import { useEffect, useRef, useState } from "react";
import { PaperPlaneRight } from "@phosphor-icons/react";
import ChatBody, { AttachButton } from "@/components/chat/ChatBody";
import { ACCEPT } from "@/components/external/uploadFiles";

const KIND = {
  "Question from team": "Question",
  "Additional info": "Additional info",
  Rejected: "Rejected",
};

// "18 Dec 2026 10:43" -> { day: "18 Dec 2026", clock: "10:43" }
const splitTime = (time = "") => {
  const at = time.lastIndexOf(" ");
  return at < 0
    ? { day: "", clock: time }
    : { day: time.slice(0, at), clock: time.slice(at + 1) };
};

/**
 * The Finding log messages as a chat: the reporter on the left, the team on the
 * right, newest at the bottom, with the question box pinned under the list.
 * onAsk(finding, text) resolves true once sent; omit it for a read-only thread.
 * viewer="reporter" flips the sides for the reporter's own portal: their messages
 * ("You") on the right, the team's on the left.
 * loadFile(id) shows "📎 name (#id)" lines as thumbnails; onAttach(files) adds the 📎 button.
 */
export default function ChatThread({
  messages,
  finding,
  onAsk,
  viewer = "team",
  placeholder = "Ask the reporter… (Enter to send, Shift+Enter for a new line)",
  ariaLabel = "Question for the reporter",
  loadFile,
  onAttach,
}) {
  const asReporter = viewer === "reporter";
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  // Open on the newest message, and follow new ones.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  const send = async () => {
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    if (await onAsk(finding, value)) setText("");
    setSending(false);
  };

  let lastDay = null;
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="chat-thread">
      <div
        ref={listRef}
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto rounded-xl bg-slate-100 p-3"
      >
        {messages.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-500">
            No messages yet.
          </p>
        )}
        {messages.map((m, i) => {
          const fromReporter =
            m.heading === "Additional info" || m.sender === "Reporter";
          const who = fromReporter
            ? asReporter
              ? "You"
              : "Reporter"
            : m.sender || "Team";
          // "mine" is the right-hand, green side: the team's, or the reporter's own.
          const mine = asReporter ? fromReporter : !fromReporter;
          const { day, clock } = splitTime(m.time);
          const showDay = day && day !== lastDay;
          lastDay = day || lastDay;
          const rejected = m.heading === "Rejected";
          const tone = rejected
            ? "border border-red-200 bg-red-50"
            : mine
              ? "bg-emerald-100"
              : "bg-white";
          return (
            <div key={i}>
              {showDay && (
                <div className="my-2 text-center">
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] text-slate-500 shadow-sm">
                    {day}
                  </span>
                </div>
              )}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-1.5 shadow-sm ${tone} ${
                    mine ? "rounded-tr-sm" : "rounded-tl-sm"
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-600">
                    {who} · {KIND[m.heading] || m.heading}
                  </div>
                  <ChatBody text={m.body} loadFile={loadFile} />
                  <div className="mt-0.5 text-right text-[10px] tabular-nums text-slate-500">
                    {clock}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {onAsk && (
        <div className="mt-3 flex items-end gap-2">
          {onAttach && (
            <AttachButton
              onAttach={onAttach}
              accept={ACCEPT}
              className="h-11 w-11 rounded-full"
            />
          )}
          <textarea
            rows={2}
            maxLength={1000}
            aria-label={ariaLabel}
            placeholder={placeholder}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            className="min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={send}
            disabled={!text.trim() || sending}
            aria-label="Send"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white disabled:opacity-40"
          >
            <PaperPlaneRight size={18} weight="fill" />
          </button>
        </div>
      )}
    </div>
  );
}
