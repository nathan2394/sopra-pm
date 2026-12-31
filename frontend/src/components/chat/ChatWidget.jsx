import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowSquareOut,
  CaretDown,
  CaretUp,
  ChatCircle,
  Check,
  MagnifyingGlass,
  X,
} from "@phosphor-icons/react";
import ChatPanelThread from "@/components/chat/ChatPanelThread";
import { splitLog, wibTime } from "@/components/LogMessages";

// Pesan dari pelapor: tambahan info atau alasan menolak hasil retest.
export const fromReporter = (m) =>
  m.heading === "Additional info" || m.sender === "Reporter";

const readSeen = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || null;
  } catch {
    return null;
  }
};

const TITLE_COUNT = /^\(\d+\) /;
const SEEN_EVENT = "chat-seen";

/**
 * Tandai percakapan sudah dibaca dari luar panel (mis. halaman tiket HP).
 * otherCount: jumlah pesan dari pihak lawan yang sudah terbaca.
 */
export const markChatRead = (storageKey, id, otherCount) => {
  const current = readSeen(storageKey);
  if (!current || current.seen[id] === otherCount) return;
  const next = { ...current, seen: { ...current.seen, [id]: otherCount } };
  localStorage.setItem(storageKey, JSON.stringify(next));
  window.dispatchEvent(new Event(SEEN_EVENT));
};

// Cuplikan untuk toast: satu baris rapi, dipotong supaya toast tidak memanjang.
const preview = (text = "", max = 120) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}…` : flat;
};

const isClosed = (f) => (f.status === "Closed" ? 1 : 0);

const shortTime = (at) => {
  if (!at) return "";
  const sameDay = at.toDateString() === new Date().toDateString();
  return at.toLocaleString(
    "en-GB",
    sameDay
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "2-digit", month: "short" },
  );
};

/** Angka kecil belum dibaca. */
function Count({ value, tone = "bg-red-600", testId }) {
  if (!value) return null;
  return (
    <span
      className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums text-white ${tone}`}
      data-testid={testId}
    >
      {value > 9 ? "9+" : value}
    </span>
  );
}

/**
 * Chat pelapor ↔ tim. Desktop: tab di tepi bawah kanan yang membuka panel ke atas.
 * HP (mobile): layar penuh, dibuka dari luar lewat open/onOpenChange.
 * Pesan tetap disimpan di Finding log tiap tiket.
 *
 * findings: tiket yang punya `description` (Finding log).
 * side: "team" atau "reporter", yaitu pihak yang sedang membuka.
 * reporterName(f): nama pelapor (tim) atau null (pelapor sendiri).
 * metaOf(f): potongan keterangan di bawah judul.
 * onSend(finding, text): resolve true bila terkirim.
 * onAttach(finding, files): kirim file lewat chat (pelapor saja).
 * loadFile(id): object URL lampiran untuk thumbnail di chat.
 * onOpenTicket(finding): buka tiketnya; panel ditutup lebih dulu.
 * storageKey: tempat tanda "sudah dibaca" di browser ini.
 * onUnreadChange(n): jumlah percakapan belum dibaca, untuk tombol di luar.
 * hidden: sembunyikan sementara (mis. saat drawer terbuka) tanpa melepas state.
 * includeEmpty: tiket yang belum punya pesan ikut tampil, supaya chat bisa
 *   dimulai dari sini tanpa membuka drawer dulu.
 */
export default function ChatWidget({
  findings,
  side,
  reporterName = () => null,
  metaOf = (f) => [f.bug_ref, f.project_name],
  onSend,
  onAttach,
  loadFile,
  onOpenTicket,
  storageKey,
  mobile = false,
  open: openProp,
  onOpenChange,
  onUnreadChange,
  hidden = false,
  includeEmpty = false,
}) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const setOpen = (value) =>
    onOpenChange ? onOpenChange(value) : setInnerOpen(value);
  const [activeId, setActiveId] = useState(null);
  const [dividerAt, setDividerAt] = useState(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [seen, setSeen] = useState(() => readSeen(storageKey));
  const lastUnread = useRef(null);
  const panelRef = useRef(null);
  // Draf balasan per tiket, supaya tidak hilang saat panel ditutup.
  const [drafts, setDrafts] = useState({});

  // Pemakaian pertama di browser ini: pesan lama dianggap sudah dibaca.
  useEffect(() => {
    if (!storageKey) return;
    const stored = readSeen(storageKey);
    if (stored) setSeen(stored);
    else {
      const first = { baseline: new Date().toISOString(), seen: {} };
      localStorage.setItem(storageKey, JSON.stringify(first));
      setSeen(first);
    }
  }, [storageKey]);

  // Ditandai dibaca di tempat lain: muat ulang.
  useEffect(() => {
    if (!storageKey) return undefined;
    const reload = () => {
      const stored = readSeen(storageKey);
      if (stored) setSeen(stored);
    };
    window.addEventListener(SEEN_EVENT, reload);
    return () => window.removeEventListener(SEEN_EVENT, reload);
  }, [storageKey]);

  const isOther = (m) => (side === "team" ? fromReporter(m) : !fromReporter(m));

  const conversations = useMemo(() => {
    const record = seen || { baseline: new Date().toISOString(), seen: {} };
    const baseline = new Date(record.baseline);
    return (
      findings
        .map((f) => {
          const messages = splitLog(f.description).messages;
          if (!messages.length)
            return includeEmpty
              ? {
                  finding: f,
                  messages,
                  last: null,
                  lastAt: null,
                  otherCount: 0,
                  unread: 0,
                }
              : null;
          const last = messages[messages.length - 1];
          const others = messages.filter(isOther);
          // Dihitung dari jumlah pesan yang sudah dibaca, bukan jam: jam di
          // Finding log hanya sampai menit.
          const readCount = record.seen[f.id];
          const unread =
            typeof readCount === "number"
              ? Math.max(0, others.length - readCount)
              : others.filter((m) => wibTime(m.time) > baseline).length;
          return {
            finding: f,
            messages,
            last,
            lastAt: wibTime(last.time),
            otherCount: others.length,
            unread,
          };
        })
        .filter(Boolean)
        // Yang sudah Closed selalu di bawah; sisanya pesan terbaru dulu, lalu
        // tiket tanpa pesan (terbaru dulu).
        .sort(
          (a, b) =>
            isClosed(a.finding) - isClosed(b.finding) ||
            (b.lastAt || 0) - (a.lastAt || 0) ||
            b.finding.id - a.finding.id,
        )
    );
  }, [findings, seen, side, includeEmpty]);

  const totalUnread = conversations.filter((c) => c.unread > 0).length;
  const active = conversations.find((c) => c.finding.id === activeId);

  useEffect(() => {
    onUnreadChange?.(totalUnread);
  }, [totalUnread, onUnreadChange]);

  // Tiket yang baru dikenal langsung dicatat jumlah pesannya, supaya pesan
  // berikutnya dihitung dari jumlah (bukan jam yang hanya sampai menit).
  useEffect(() => {
    // Tiket yang belum punya pesan dicatat 0, supaya pesan pertamanya terhitung.
    if (!seen) return;
    const byId = new Map(conversations.map((c) => [c.finding.id, c]));
    const missing = findings.filter((f) => typeof seen.seen[f.id] !== "number");
    if (!missing.length) return;
    const next = { ...seen, seen: { ...seen.seen } };
    missing.forEach((f) => {
      const c = byId.get(f.id);
      next.seen[f.id] = c ? c.otherCount - c.unread : 0;
    });
    localStorage.setItem(storageKey, JSON.stringify(next));
    setSeen(next);
  }, [conversations, findings, seen, storageKey]);

  const markRead = (id, otherCount) => {
    const current = readSeen(storageKey) || {
      baseline: new Date().toISOString(),
      seen: {},
    };
    if (current.seen[id] === otherCount) return;
    const next = { ...current, seen: { ...current.seen, [id]: otherCount } };
    localStorage.setItem(storageKey, JSON.stringify(next));
    setSeen(next);
  };

  // Percakapan yang sedang dibuka ikut dibaca saat pesan baru masuk.
  const activeOthers = active?.otherCount;
  useEffect(() => {
    if (open && activeId && activeOthers !== undefined)
      markRead(activeId, activeOthers);
  }, [open, activeId, activeOthers]);

  // Garis "New messages" di atas pesan pertama yang belum dibaca.
  const openConversation = (c) => {
    let index = null;
    if (c.unread) {
      let others = 0;
      const readBefore = c.otherCount - c.unread;
      index = c.messages.findIndex((m) => isOther(m) && ++others > readBefore);
    }
    setDividerAt(index);
    setActiveId(c.finding.id);
  };

  // Pesan baru setelah halaman dimuat: toast dengan tombol View.
  useEffect(() => {
    // Tunggu data pertama, supaya pesan lama tidak muncul sebagai toast.
    if (!findings.length) return;
    const previous = lastUnread.current;
    lastUnread.current = Object.fromEntries(
      conversations.map((c) => [c.finding.id, c.unread]),
    );
    if (!previous) return;
    conversations
      .filter(
        (c) =>
          c.unread > (previous[c.finding.id] || 0) &&
          !(open && c.finding.id === activeId),
      )
      .slice(0, 3)
      .forEach((c) => {
        toast(`New message · ${c.finding.bug_ref}`, {
          id: `chat-${c.finding.id}`,
          description: (
            <span className="line-clamp-2">{preview(c.last.body)}</span>
          ),
          action: {
            label: "View",
            onClick: () => {
              openConversation(c);
              setOpen(true);
            },
          },
        });
      });
  }, [conversations, findings.length]);

  // Jumlah belum dibaca di judul tab, supaya terlihat dari tab lain.
  useEffect(() => {
    const base = document.title.replace(TITLE_COUNT, "");
    document.title = totalUnread ? `(${totalUnread}) ${base}` : base;
  }, [totalUnread]);
  useEffect(
    () => () => {
      document.title = document.title.replace(TITLE_COUNT, "");
    },
    [],
  );

  // Esc menutup panel.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Klik di luar panel menutupnya (desktop). Klik di toast tidak ikut menutup.
  useEffect(() => {
    if (!open || mobile) return undefined;
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target)) return;
      if (e.target.closest?.("[data-sonner-toaster]")) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, mobile]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return conversations.filter(
      (c) =>
        (filter === "all" || c.unread > 0) &&
        (!query ||
          [c.finding.title, c.finding.bug_ref, reporterName(c.finding)]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(query)),
    );
  }, [conversations, filter, search]);

  if (hidden) return null;
  if (mobile && !open) return null;

  const senderOf = (m) =>
    fromReporter(m)
      ? side === "reporter"
        ? "You"
        : reporterName(active?.finding) || "Reporter"
      : m.sender || "Team";

  const close = () => setOpen(false);

  const listView = (
    <>
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5">
        <button
          type="button"
          onClick={close}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-label="Close messages"
        >
          <span className="text-sm font-semibold text-slate-900">Messages</span>
          {totalUnread > 0 && (
            <span className="text-xs text-slate-500">{totalUnread} unread</span>
          )}
        </button>
        <button
          type="button"
          onClick={close}
          aria-label="Close messages"
          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          {mobile ? <X size={18} /> : <CaretDown size={16} />}
        </button>
      </div>

      {conversations.length > 0 && (
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2">
          <div className="flex rounded-md bg-slate-100 p-0.5 text-xs font-medium">
            {[
              ["all", "All"],
              ["unread", "Unread"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`rounded px-2.5 py-1 ${
                  filter === key
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <MagnifyingGlass
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
              aria-label="Search conversations"
              className="h-8 w-full rounded-md border border-slate-200 bg-white pl-8 pr-2 text-sm placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">
            {conversations.length === 0
              ? side === "team"
                ? includeEmpty
                  ? "No reporter findings to chat about yet."
                  : "No conversations with reporters yet. Questions you send from a ticket appear here."
                : includeEmpty
                  ? "No reports yet."
                  : "No messages yet. When the team asks about a report, it appears here."
              : filter === "unread" && !search.trim()
                ? "You're all caught up."
                : "No conversations match your search."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((c, i) => {
              const f = c.finding;
              const closed = isClosed(f) === 1;
              // Judul kecil sekali, di atas tiket Closed pertama.
              const firstClosed =
                closed && (i === 0 || !isClosed(visible[i - 1].finding));
              const lastFrom = !c.last
                ? null
                : fromReporter(c.last)
                  ? side === "reporter"
                    ? "You"
                    : reporterName(f) || "Reporter"
                  : c.last.sender || "Team";
              return (
                <li key={f.id}>
                  {firstClosed && (
                    <div className="bg-slate-50 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Closed
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openConversation(c)}
                    className={`block w-full px-4 py-3 text-left hover:bg-slate-50 ${
                      closed ? "bg-slate-50/60" : ""
                    }`}
                    data-testid={`chat-conversation-${f.id}`}
                  >
                    <span className="flex items-baseline gap-2">
                      <span
                        className={`min-w-0 flex-1 truncate text-sm ${
                          c.unread
                            ? "font-semibold text-slate-900"
                            : closed
                              ? "font-medium text-slate-500 line-through decoration-slate-300"
                              : "font-medium text-slate-700"
                        }`}
                      >
                        {f.title}
                      </span>
                      <span
                        className={`shrink-0 text-[11px] tabular-nums ${
                          c.unread ? "text-blue-700" : "text-slate-400"
                        }`}
                      >
                        {shortTime(c.lastAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
                        {metaOf(f).filter(Boolean).join(" · ")}
                      </span>
                      {closed && (
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 text-[11px] font-semibold text-emerald-700"
                          data-testid={`chat-closed-${f.id}`}
                        >
                          <Check size={11} weight="bold" />
                          Closed
                        </span>
                      )}
                      <Count value={c.unread} tone="bg-blue-600" />
                    </span>
                    {c.last ? (
                      <span className="mt-1 block truncate text-xs text-slate-500">
                        <span className="text-slate-700">{lastFrom}:</span>{" "}
                        {c.last.body}
                      </span>
                    ) : (
                      <span className="mt-1 block truncate text-xs italic text-slate-400">
                        No messages yet · Start a conversation
                      </span>
                    )}
                    {c.unread > 0 && <span className="sr-only">(unread)</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );

  const threadView = active && (
    <>
      <div className="flex items-start gap-2 border-b border-slate-200 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setActiveId(null)}
          aria-label="Back to conversations"
          className="mt-0.5 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <ArrowLeft size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-900">
            {active.finding.title}
          </div>
          <div className="truncate text-xs text-slate-500">
            {[
              ...metaOf(active.finding),
              side === "team" && active.finding.status,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            close();
            onOpenTicket(active.finding);
          }}
          className="mt-0.5 flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
          data-testid="chat-open-ticket"
        >
          Open Finding <ArrowSquareOut size={12} />
        </button>
        {mobile && (
          <button
            type="button"
            onClick={close}
            aria-label="Close messages"
            className="mt-0.5 rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        )}
      </div>
      <ChatPanelThread
        draft={drafts[active.finding.id] || ""}
        onDraftChange={(value) =>
          setDrafts((d) => ({ ...d, [active.finding.id]: value }))
        }
        key={active.finding.id}
        messages={active.messages}
        isMine={(m) => !isOther(m)}
        senderOf={senderOf}
        unreadFrom={dividerAt}
        closed={active.finding.status === "Closed"}
        onSend={(text) => onSend(active.finding, text)}
        loadFile={loadFile}
        onAttach={
          onAttach ? (files) => onAttach(active.finding, files) : undefined
        }
        placeholder={
          side === "team"
            ? `Reply to ${reporterName(active.finding) || "the reporter"}…`
            : "Reply to the team…"
        }
      />
    </>
  );

  if (mobile)
    return (
      <div
        className="fixed inset-0 z-40 flex flex-col bg-white pb-[env(safe-area-inset-bottom)]"
        data-testid="chat-panel"
      >
        {threadView || listView}
      </div>
    );

  return (
    <div className="fixed bottom-0 right-6 z-40">
      {open ? (
        <div
          ref={panelRef}
          className="flex h-[560px] max-h-[calc(100dvh-4rem)] w-[380px] flex-col overflow-hidden rounded-t-lg border border-b-0 border-slate-200 bg-white shadow-lg"
          data-testid="chat-panel"
        >
          {threadView || listView}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={
            totalUnread ? `Messages, ${totalUnread} unread` : "Messages"
          }
          className="flex h-10 w-60 items-center gap-2 rounded-t-lg border border-b-0 border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 shadow-[0_-1px_6px_rgba(15,23,42,0.06)] hover:bg-slate-50"
          data-testid="chat-toggle"
        >
          <ChatCircle size={18} className="text-slate-500" />
          Messages
          <span className="ml-auto flex items-center gap-2">
            <Count value={totalUnread} testId="chat-unread" />
            <CaretUp size={14} className="text-slate-400" />
          </span>
        </button>
      )}
    </div>
  );
}
