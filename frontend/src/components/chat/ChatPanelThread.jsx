import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PaperPlaneRight } from "@phosphor-icons/react";
import ChatBody, { AttachButton } from "@/components/chat/ChatBody";
import { ACCEPT } from "@/components/external/uploadFiles";

// Hanya pesan yang mengubah alur yang diberi label; tanya-jawab biasa tidak.
const LABEL = {
  Rejected: ["Rejected retest", "text-red-700"],
  "Fixed by team": ["Closed · fixed", "text-slate-500"],
  "Closed by team": ["Closed · not a bug", "text-slate-500"],
};

const MAX_INPUT_HEIGHT = 96;

// "18 Dec 2026 10:43" -> ["18 Dec 2026", "10:43"]
const splitTime = (time = "") => {
  const at = time.lastIndexOf(" ");
  return at < 0 ? ["", time] : [time.slice(0, at), time.slice(at + 1)];
};

/**
 * Isi percakapan di panel chat: gelembung pesan dan kotak balas.
 * isMine(m): pesan dari pihak yang sedang membuka (tampil di kanan).
 * senderOf(m): nama yang ditampilkan di atas kelompok pesan.
 * unreadFrom: indeks pesan pertama yang belum dibaca (garis "New messages").
 * onSend(text): resolve true bila terkirim; teks tetap ada bila gagal.
 * draft/onDraftChange: isi kotak balas, disimpan oleh pemanggil.
 * autoFocus: fokus ke kotak balas saat dibuka (false di halaman tiket HP).
 * loadFile(id): object URL lampiran, untuk menampilkan baris "📎 nama (#id)".
 * onAttach(files): kirim file lewat chat; tanpa ini tombol 📎 tidak tampil.
 * Tanpa onSend: baca saja, tanpa kotak balas.
 */
export default function ChatPanelThread({
  messages,
  isMine,
  senderOf,
  unreadFrom,
  closed,
  onSend,
  placeholder,
  draft = "",
  onDraftChange,
  autoFocus = true,
  loadFile,
  onAttach,
}) {
  // Draf disimpan di ChatWidget, supaya tetap ada saat panel dibuka lagi.
  const text = draft;
  const setText = onDraftChange;
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  // Kotak balas tumbuh mengikuti isi sampai 4 baris.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, MAX_INPUT_HEIGHT)}px`;
    // Scrollbar hanya muncul setelah lewat 4 baris.
    input.style.overflowY =
      input.scrollHeight > MAX_INPUT_HEIGHT ? "auto" : "hidden";
  }, [text]);

  const send = async () => {
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    if (await onSend(value)) setText("");
    setSending(false);
    inputRef.current?.focus();
  };

  let lastDay = null;
  let lastSender = null;
  return (
    <>
      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-y-auto bg-slate-50 px-4 py-3"
        data-testid="chat-thread"
      >
        {messages.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-500">
            No messages yet.
          </p>
        )}
        {messages.map((m, i) => {
          const [day, clock] = splitTime(m.time);
          const newDay = day && day !== lastDay;
          const mine = isMine(m);
          const sender = senderOf(m);
          const showSender =
            newDay || sender !== lastSender || i === unreadFrom;
          lastDay = day || lastDay;
          lastSender = sender;
          const [label, labelTone] = LABEL[m.heading] || [];
          const tone =
            m.heading === "Rejected"
              ? "border-red-200 bg-red-50"
              : mine
                ? "border-blue-100 bg-blue-50"
                : "border-slate-200 bg-white";
          return (
            <div key={i}>
              {newDay && (
                <div className="my-3 text-center text-[11px] text-slate-400">
                  {day}
                </div>
              )}
              {i === unreadFrom && (
                <div
                  className="my-3 flex items-center gap-2 text-[11px] font-medium text-blue-700"
                  data-testid="chat-unread-divider"
                >
                  <span className="h-px flex-1 bg-blue-200" />
                  New messages
                  <span className="h-px flex-1 bg-blue-200" />
                </div>
              )}
              <div
                className={`flex flex-col ${mine ? "items-end" : "items-start"} ${
                  showSender ? "mt-3" : "mt-1"
                }`}
              >
                {showSender && (
                  <span className="mb-1 px-1 text-[11px] font-medium text-slate-500">
                    {sender}
                  </span>
                )}
                <div
                  className={`max-w-[85%] rounded-lg border px-3 py-1.5 ${tone}`}
                >
                  {label && (
                    <div className={`text-[11px] font-semibold ${labelTone}`}>
                      {label}
                    </div>
                  )}
                  <ChatBody text={m.body} loadFile={loadFile} />
                  <div className="text-right text-[10px] tabular-nums text-slate-400">
                    {clock}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {closed ? (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
          This report is closed. Replies are turned off.
        </div>
      ) : !onSend ? null : (
        <div className="border-t border-slate-200 bg-white px-3 pb-2 pt-3">
          <div className="flex items-end gap-2">
            {onAttach && (
              <AttachButton
                onAttach={onAttach}
                accept={ACCEPT}
                className="h-9 w-9 rounded-md"
              />
            )}
            <textarea
              ref={inputRef}
              rows={1}
              maxLength={1000}
              aria-label="Reply"
              placeholder={placeholder}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              className="min-h-[36px] flex-1 resize-none rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-5 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={send}
              disabled={!text.trim() || sending}
              aria-label="Send"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400"
            >
              <PaperPlaneRight size={16} weight="fill" />
            </button>
          </div>
          <p className="mt-1 px-1 text-[11px] text-slate-400">
            {sending
              ? "Sending…"
              : "Enter to send · Shift+Enter for a new line"}
          </p>
        </div>
      )}
    </>
  );
}
