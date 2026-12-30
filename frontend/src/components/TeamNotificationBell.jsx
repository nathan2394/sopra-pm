import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell } from "@phosphor-icons/react";
import { fetchQaFindings } from "@/lib/api";
import { qaCanDev, qaCanTest } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  SEEN_EVENT,
  isUnseen,
  markAllSeen,
  markSeen,
  notificationOf,
  seenRecord,
  watches,
} from "@/components/mobile/ticketSeen";

const MAX_ITEMS = 30;

const formatTime = (value) =>
  value.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Lonceng QA di header desktop: hanya progres (temuan baru, reopened, respons dev).
 * Balasan pelapor ada di chat kanan bawah (TeamChat). Tanda dibaca disimpan di browser ini.
 */
export default function TeamNotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isDev = qaCanDev(user?.role);
  const allowed = isDev || qaCanTest(user?.role);
  const [findings, setFindings] = useState([]);
  const [open, setOpen] = useState(false);
  // Naik setiap ada tiket yang ditandai dibaca, supaya hitungan dibaca ulang.
  const [version, setVersion] = useState(0);

  // Diambil ulang saat pindah halaman dan saat jendela kembali aktif.
  useEffect(() => {
    if (!allowed || !user?.id) return undefined;
    let live = true;
    const load = () =>
      fetchQaFindings()
        .then((rows) => live && setFindings(rows))
        .catch(() => {});
    load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [allowed, user?.id, location.pathname]);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(SEEN_EVENT, bump);
    return () => window.removeEventListener(SEEN_EVENT, bump);
  }, []);

  const items = useMemo(() => {
    if (!user?.id) return [];
    const record = seenRecord(user.id);
    return findings
      .filter((f) => watches(f, isDev, user.id))
      .map((f) => ({ f, note: notificationOf(f, isDev, false) }))
      .filter((item) => item.note)
      .map((item) => ({
        ...item,
        unread: isUnseen(item.f, isDev, user.id, record, false),
      }))
      .sort((a, b) => b.note.at.getTime() - a.note.at.getTime())
      .slice(0, MAX_ITEMS);
    // version: re-read the seen record after something was marked read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findings, isDev, user?.id, version]);

  if (!allowed) return null;
  const count = items.filter((i) => i.unread).length;

  const openTicket = (f) => {
    setOpen(false);
    markSeen(user.id, f, isDev);
    navigate(`/quality/${f.project_id}?finding=${f.id}`);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative h-9 w-9 p-0"
          aria-label={
            count ? `Notifications, ${count} unread` : "Notifications"
          }
          data-testid="team-notifications"
        >
          <Bell size={19} />
          {count > 0 && (
            <span
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white"
              data-testid="team-notifications-count"
            >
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
              onClick={() => markAllSeen(user.id, findings, isDev)}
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
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {items.map(({ f, note, unread }) => (
              <li key={f.id}>
                <button
                  type="button"
                  className="flex w-full gap-2 px-3 py-2 text-left hover:bg-slate-50"
                  onClick={() => openTicket(f)}
                  data-testid={`team-notification-${f.id}`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      unread ? "bg-blue-600" : "bg-transparent"
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm ${
                        unread
                          ? "font-semibold text-slate-900"
                          : "text-slate-500"
                      }`}
                    >
                      {note.title}
                      {unread && <span className="sr-only"> (unread)</span>}
                    </span>
                    <span className="line-clamp-2 block whitespace-pre-line text-xs text-slate-500">
                      {note.body}
                    </span>
                    <span className="block text-xs text-slate-400">
                      {f.project_name} · {formatTime(note.at)}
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
