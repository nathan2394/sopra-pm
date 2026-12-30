import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { fetchQaFindings } from "@/lib/api";
import { qaCanDev } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { timeAgo } from "@/components/mobile/ticketUi";
import {
  isUnseen,
  markAllSeen,
  notificationOf,
  seenRecord,
  watches,
} from "@/components/mobile/ticketSeen";

export default function MobileNotifications() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isDev = qaCanDev(user?.role);
  const [findings, setFindings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    fetchQaFindings()
      .then(setFindings)
      .catch((requestError) =>
        setError(
          requestError?.response?.data?.detail ||
            "Couldn't load notifications.",
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  // Developers are told about every ticket; testers about their own plus external reports.
  const items = useMemo(
    () =>
      findings
        .filter((f) => watches(f, isDev, user?.id))
        // Hanya progres; balasan pelapor ada di Messages.
        .map((f) => ({ f, note: notificationOf(f, isDev, false) }))
        .filter((item) => item.note)
        .sort((a, b) => b.note.at.getTime() - a.note.at.getTime())
        .slice(0, 50),
    [findings, isDev, user?.id],
  );

  // version only forces a re-read of the seen-record after "Mark all as read".
  const seen = user?.id ? seenRecord(user.id) : null;
  const unseenCount = seen
    ? items.filter((item) => isUnseen(item.f, isDev, user.id, seen, false))
        .length
    : 0;

  return (
    <div className="pb-6" data-testid="mobile-notifications" data-v={version}>
      <header className="flex items-center justify-between bg-white px-4 pb-3 pt-6">
        <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
        {unseenCount > 0 && (
          <button
            type="button"
            onClick={() => {
              markAllSeen(user.id, findings, isDev);
              setVersion((v) => v + 1);
            }}
            className="text-sm font-semibold text-blue-600"
          >
            Mark all as read
          </button>
        )}
      </header>

      <div className="space-y-2 px-4 pt-4">
        {error && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {error}
          </div>
        )}
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading…</p>
        ) : items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            No notifications yet.
          </p>
        ) : (
          items.map(({ f, note }) => {
            const unseen = seen
              ? isUnseen(f, isDev, user.id, seen, false)
              : false;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => navigate(`/m/tiket/${f.id}`)}
                className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left ${
                  unseen
                    ? "border-blue-200 bg-blue-50/60"
                    : "border-slate-200 bg-white"
                }`}
              >
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    unseen ? "bg-blue-600" : "bg-transparent"
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">
                    {note.title}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block whitespace-pre-line text-sm text-slate-600">
                    {note.body}
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {timeAgo(note.at)}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
