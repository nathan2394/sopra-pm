import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { fetchQaFindings } from "@/lib/api";
import {
  envLabel,
  qaCanDev,
  qaCanRetest,
  qaCanTest,
  QA_KATEGORI_LABEL,
  QA_KATEGORI_TONE,
  QA_TONE,
} from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import NotificationButton from "@/components/mobile/NotificationButton";
import { ticketNote, ticketStatus } from "@/components/mobile/ticketUi";
import { isUnseen, seenRecord } from "@/components/mobile/ticketSeen";

const FILTERS = [
  ["all", "All"],
  ["open", "Open"],
  ["infix", "In fix"],
  ["ready", "Ready to retest"],
  ["closed", "Closed"],
];

// Laporan pelapor eksternal di-acc pelapornya, bukan QA.
const waitsReporter = (finding) => finding.reported_by_role === "Eksternal";

export default function MobileTickets() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isDev = qaCanDev(user?.role);
  const canRetest = qaCanRetest(user?.role);
  const canTest = qaCanTest(user?.role);
  const [findings, setFindings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    fetchQaFindings()
      .then(setFindings)
      .catch((requestError) =>
        setError(
          requestError?.response?.data?.detail || "Couldn't load findings.",
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  // Developers see every ticket; testers see their own and external reports.
  const tickets = useMemo(() => {
    const mine = isDev
      ? findings
      : findings.filter(
          (f) =>
            Number(f.reported_by_id) === Number(user?.id) ||
            (canTest && f.reported_by_role === "Eksternal"),
        );
    return mine
      .map((f) => ({ f, status: ticketStatus(f) }))
      .sort((a, b) => {
        const ra = a.status.key === "ready" && !waitsReporter(a.f) ? 0 : 1;
        const rb = b.status.key === "ready" && !waitsReporter(b.f) ? 0 : 1;
        return ra - rb || b.f.id - a.f.id;
      });
  }, [findings, isDev, canTest, user?.id]);

  // One read of the seen-record per render; a ticket is "New" until it is opened.
  const seen = user?.id ? seenRecord(user.id) : null;
  const isNew = (f) => (seen ? isUnseen(f, isDev, user.id, seen) : false);

  const count = (key) =>
    key === "all"
      ? tickets.length
      : tickets.filter((t) => t.status.chip === key).length;
  const shown = tickets.filter(
    (t) => filter === "all" || t.status.chip === filter,
  );

  return (
    <div className="pb-6" data-testid="mobile-tickets">
      <header className="bg-white px-4 pb-3 pt-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-slate-900">
            {isDev || canTest ? "Findings" : "My findings"}
          </h1>
          <NotificationButton />
        </div>
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${
                filter === key
                  ? "border-blue-600 bg-blue-600 font-semibold text-white"
                  : "border-slate-300 bg-white text-slate-600"
              }`}
            >
              {label} {count(key)}
            </button>
          ))}
        </div>
      </header>

      <div className="space-y-3 px-4 pt-4">
        {error && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {error}
          </div>
        )}
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            No findings yet.
          </p>
        ) : (
          shown.map(({ f, status }) => (
            <div
              key={f.id}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/m/tiket/${f.id}`)}
              onKeyDown={(e) =>
                e.key === "Enter" && navigate(`/m/tiket/${f.id}`)
              }
              className={`cursor-pointer rounded-xl bg-white p-3 ${
                status.key === "ready" && !waitsReporter(f)
                  ? "border-2 border-orange-400"
                  : "border border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  {f.bug_ref} · {f.project_code || f.project_name}
                  {isNew(f) && (
                    <span
                      data-testid="mobile-new-label"
                      className="ml-2 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                    >
                      ● New
                    </span>
                  )}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ${status.pill}`}
                >
                  ● {status.label}
                </span>
              </div>
              <div className="mt-1.5 font-semibold text-slate-900">
                {f.title}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    QA_TONE[QA_KATEGORI_TONE[f.kategori]] || QA_TONE.gray
                  }`}
                >
                  {QA_KATEGORI_LABEL[f.kategori] || f.kategori}
                </span>
                <span>{envLabel(f.environment)}</span>
                {f.reported_by_role === "Eksternal" && (
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                    External
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                {status.key === "ready" && waitsReporter(f)
                  ? "Waiting for reporter"
                  : ticketNote(f)}
              </div>
              {status.key === "ready" &&
                canRetest &&
                f.reported_by_role !== "Eksternal" && (
                  <Button
                    className="mt-3 w-full"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/m/tiket/${f.id}`);
                    }}
                  >
                    Retest now
                  </Button>
                )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
