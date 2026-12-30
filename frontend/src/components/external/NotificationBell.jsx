import { useEffect, useState } from "react";
import { Bell } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

// Cuplikan terakhir dan riwayat notifikasi disimpan di browser ini saja, per akun.
const seenKey = (userId) => `sopra_ext_seen_${userId}`;
const historyKey = (userId) => `sopra_ext_notif_${userId}`;
const MAX_ITEMS = 30;
// Pertanyaan tim sekarang masuk ke chat; notifikasi lama berteks ini disaring.
const OLD_QUESTION_TEXT = "New question from the team";

const readStored = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
};

/** Riwayat perubahan status temuan milik sendiri, terbaru di atas. */
export function useNotifications(userId, mine, openId) {
  const [items, setItems] = useState([]);

  // Membaca dan menulis localStorage di sini, bukan di dalam setState,
  // supaya satu perubahan tidak tercatat dua kali.
  useEffect(() => {
    if (!userId) return;
    const seen = readStored(seenKey(userId), {});
    const now = new Date().toISOString();
    const added = [];

    mine.forEach((f) => {
      const questions = f.question_count || 0;
      // Temuan yang baru dikenal: statusnya dianggap sudah dilihat,
      // tetapi pertanyaan tim tetap menjadi notifikasi.
      const last = seen[f.id] || { status: f.status, questions: 0 };
      const text =
        f.status !== last.status ? `Status changed to ${f.status}` : "";
      if (text)
        added.push({
          key: `${f.id}-${now}`,
          findingId: f.id,
          bugRef: f.bug_ref,
          title: f.title,
          text,
          at: now,
          read: false,
        });
      seen[f.id] = { status: f.status, questions };
    });

    const next = [...added, ...readStored(historyKey(userId), [])]
      .filter((n) => n.text !== OLD_QUESTION_TEXT)
      .slice(0, MAX_ITEMS)
      // Membuka laporannya berarti notifikasinya sudah dibaca.
      .map((n) => (n.findingId === openId ? { ...n, read: true } : n));
    localStorage.setItem(seenKey(userId), JSON.stringify(seen));
    localStorage.setItem(historyKey(userId), JSON.stringify(next));
    setItems(next);
  }, [userId, mine, openId]);

  const markAllRead = () => {
    const next = items.map((n) => ({ ...n, read: true }));
    localStorage.setItem(historyKey(userId), JSON.stringify(next));
    setItems(next);
  };

  return { items, markAllRead };
}

const formatTime = (value) =>
  new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function NotificationBell({ items, onOpen, onMarkAllRead }) {
  const [open, setOpen] = useState(false);
  const count = items.filter((n) => !n.read).length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative"
          aria-label={
            count ? `Notifications, ${count} unread` : "Notifications"
          }
          data-testid="portal-notifications"
        >
          <Bell size={18} />
          {count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
              {count > 9 ? "9+" : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
          <span className="text-sm font-semibold text-slate-900">
            Notifications
          </span>
          {count > 0 && (
            <button
              type="button"
              className="text-xs text-blue-600 hover:underline"
              onClick={onMarkAllRead}
            >
              Mark all as read
            </button>
          )}
        </div>
        {items.length === 0 ? (
          <div className="px-3 py-6 text-center text-sm text-slate-500">
            No notifications yet.
          </div>
        ) : (
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {items.map((n) => (
              <li key={n.key}>
                <button
                  type="button"
                  className="flex w-full gap-2 px-3 py-2 text-left hover:bg-slate-50"
                  onClick={() => {
                    setOpen(false);
                    onOpen(n.findingId);
                  }}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      n.read ? "bg-transparent" : "bg-blue-600"
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm ${
                        n.read
                          ? "text-slate-500"
                          : "font-semibold text-slate-900"
                      }`}
                    >
                      {n.text}
                      {!n.read && <span className="sr-only"> (unread)</span>}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {n.bugRef} · {n.title}
                    </span>
                    <span className="block text-xs text-slate-400">
                      {formatTime(n.at)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
