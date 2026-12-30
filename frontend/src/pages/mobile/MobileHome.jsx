import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRight,
  CalendarBlank,
  CaretDown,
  CheckCircle,
  ClipboardText,
  ShieldCheck,
  Warning,
  Wrench,
} from "@phosphor-icons/react";
import {
  fetchQaProjects,
  fetchQaFindings,
  fetchQaPeriods,
  updateQaFinding,
} from "@/lib/api";
import {
  envLabel,
  qaCanRetest,
  QA_KATEGORI_LABEL,
  QA_KATEGORI_TONE,
  QA_TONE,
} from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { dateOf, statusOf, summarizeProject } from "@/lib/qaScore";
import { Button } from "@/components/ui/button";
import { canAskReporter } from "@/components/AskReporter";
import RetestActions from "@/components/mobile/RetestActions";
import NotificationButton from "@/components/mobile/NotificationButton";
import ScoreBreakdown from "@/components/mobile/ScoreBreakdown";
import ScoreRing from "@/components/mobile/ScoreRing";
import { timeAgo } from "@/components/mobile/ticketUi";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import LogMessages, { splitLog } from "@/components/LogMessages";

const PROJECT_KEY = "qa-mobile-project";

function Stat({ label, value, valueClass, icon, iconClass }) {
  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-2.5">
      {/* Tinggi dua baris tetap, supaya angka tiap kartu sejajar. */}
      <div className="flex min-h-8 items-start gap-1">
        <span className={`mt-0.5 shrink-0 ${iconClass}`}>{icon}</span>
        <span className="text-[11px] font-medium leading-4 text-slate-600">
          {label}
        </span>
      </div>
      <div
        className={`mt-auto pt-2 text-2xl font-bold tabular-nums ${valueClass}`}
      >
        {value}
      </div>
    </div>
  );
}

export default function MobileHome() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [findings, setFindings] = useState([]);
  const [projects, setProjects] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [projectId, setProjectId] = useState(() => {
    try {
      return Number(localStorage.getItem(PROJECT_KEY)) || null;
    } catch {
      return null;
    }
  });
  const [picking, setPicking] = useState(false);
  // Tab beranda: "SIT", "Testing" (UAT), "Production", "All", atau null = default.
  const [picked, setPicked] = useState(null);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [retestFor, setRetestFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const canRetest = qaCanRetest(user?.role);
  // Titik di avatar: hijau bila perangkat terhubung ke jaringan.
  const [online, setOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  const load = async () => {
    try {
      const [findingRows, projectRows, periodRows] = await Promise.all([
        fetchQaFindings(),
        fetchQaProjects(),
        fetchQaPeriods(),
      ]);
      setFindings(findingRows);
      setProjects(projectRows.filter((p) => p.status !== "Archived"));
      setPeriods(periodRows);
      setError("");
    } catch (requestError) {
      setError(
        requestError?.response?.data?.detail || "Couldn't load data.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const project = projects.find((p) => p.id === projectId) || projects[0];
  const activeOf = (env) =>
    project
      ? periods.find(
          (p) =>
            p.project_id === project.id &&
            p.status === "Active" &&
            p.environment === env,
        )
      : undefined;
  // Tab pertama yang terbuka adalah All.
  const env = picked ?? "All";
  const isPeriodTab = env === "SIT" || env === "Testing";
  const period = isPeriodTab ? activeOf(env) : undefined;
  const stage = env === "All" ? "All" : envLabel(env);
  const projectFindings = project
    ? findings.filter((f) => f.project_id === project.id)
    : [];
  // All = semua temuan proyek (skor sama dengan web); Production = semua temuan
  // Production; SIT/UAT = temuan periode aktifnya.
  const shown =
    env === "All"
      ? projectFindings
      : env === "Production"
        ? projectFindings.filter((f) => f.environment === "Production")
        : period
          ? findings.filter((f) => f.qa_period_id === period.id)
          : [];
  const sum = summarizeProject(shown);
  const counts = shown.reduce((acc, f) => {
    const key = statusOf(f).key;
    // Menunggu pelapor, bukan QA; sama dengan daftar To Retest.
    if (key === "ready" && f.reported_by_role === "Eksternal") return acc;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const rawDays = period?.end_date
    ? Math.ceil((new Date(period.end_date).getTime() - Date.now()) / 86400000)
    : NaN;
  const daysLeft = Number.isNaN(rawDays) ? null : rawDays;

  const toRetest = project
    ? findings
        .filter(
          // Laporan pelapor eksternal menunggu pelapornya, bukan QA.
          (f) =>
            f.project_id === project.id &&
            statusOf(f).key === "ready" &&
            f.reported_by_role !== "Eksternal",
        )
        .sort(
          (a, b) =>
            (dateOf(b.check_at)?.getTime() || 0) -
            (dateOf(a.check_at)?.getTime() || 0),
        )
    : [];

  const pickProject = (id) => {
    setProjectId(id);
    setPicked(null);
    try {
      localStorage.setItem(PROJECT_KEY, String(id));
    } catch {
      // Remembering the choice is a convenience only.
    }
    setPicking(false);
  };

  const retest = async (value, note) => {
    setBusy(true);
    try {
      await updateQaFinding(retestFor.id, {
        retest_status: value,
        ...(note?.trim() ? { retest_note: note.trim() } : {}),
      });
      toast.success(
        value === "OK" || value === "Diluar Lingkup"
          ? "Finding closed"
          : value === "NOK"
            ? "Finding reopened"
            : "Retest status saved",
      );
      setRetestFor(null);
      await load();
    } catch (requestError) {
      toast.error(requestError?.response?.data?.detail || "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  const firstName = (user?.name || "").split(" ")[0] || "—";
  const initials = (user?.name || "?")
    .split(" ")
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const today = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  // Label status di kartu proyek, mengikuti tab yang dipilih.
  const statusPill =
    env === "All"
      ? { text: "All stages", cls: "bg-slate-100 text-slate-600" }
      : env === "Production"
        ? { text: "Lifetime", cls: "bg-blue-50 text-blue-700" }
        : period
          ? {
              text: `${stage} Active${
                daysLeft === null
                  ? ""
                  : daysLeft < 0
                    ? ` · ${-daysLeft} days overdue`
                    : ` · ${daysLeft} days left`
              }`,
              cls:
                daysLeft !== null && daysLeft < 0
                  ? "bg-red-50 text-red-700"
                  : "bg-green-50 text-green-700",
            }
          : { text: `No active ${stage}`, cls: "bg-slate-100 text-slate-500" };
  const pill = (f) =>
    `rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
      QA_TONE[QA_KATEGORI_TONE[f.kategori]] || QA_TONE.gray
    }`;

  return (
    <div className="pb-6" data-testid="mobile-home">
      <header className="flex items-center justify-between bg-white px-4 pb-4 pt-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Hi, {firstName}
          </h1>
          <p className="flex items-center gap-1 text-xs text-slate-500">
            {user?.role || "—"} ·
            <CalendarBlank size={13} />
            {today}
          </p>
        </div>
        <div className="flex items-center gap-2">
        <NotificationButton />
        <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
          {initials}
          <span
            className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${
              online ? "bg-green-500" : "bg-slate-400"
            }`}
            title={online ? "Online" : "Offline"}
            data-testid="mobile-online-dot"
          />
        </div>
        </div>
      </header>

      <div className="space-y-4 px-4 pt-4">
        {error && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {error}
          </div>
        )}
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading…</p>
        ) : !project ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No applications yet.
          </p>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                style={{ backgroundColor: project.color || "#2563EB" }}
              >
                {project.code || project.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="truncate font-semibold text-slate-900">
                  {project.name}
                </span>
                <CaretDown size={14} className="shrink-0 text-slate-400" />
              </span>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusPill.cls}`}
                data-testid="mobile-stage-pill"
              >
                ● {statusPill.text}
              </span>
            </button>

            <div
              className="grid grid-cols-4 rounded-xl bg-slate-100 p-1"
              data-testid="mobile-stage-tabs"
            >
              {["All", "SIT", "Testing", "Production"].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPicked(tab)}
                  className={`rounded-lg px-1 py-2 text-sm font-semibold ${
                    env === tab
                      ? "bg-blue-600 text-white shadow-sm"
                      : "text-slate-600"
                  }`}
                  data-testid={`mobile-stage-${tab}`}
                >
                  {envLabel(tab)}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 p-4 text-white shadow-md">
              <ScoreRing value={sum.score} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold opacity-90">
                  Application Score
                </div>
                <div className="mt-0.5">
                  <span className="text-3xl font-bold">
                    {sum.score ?? "—"}
                  </span>
                  {sum.score !== null && (
                    <span className="ml-1 text-base opacity-80">/ 100</span>
                  )}
                </div>
                <p className="mt-0.5 text-xs opacity-90">
                  {sum.total
                    ? `${sum.score === 100 ? "Perfect score · " : ""}${sum.closed} of ${sum.total} findings closed${
                        sum.score === 100 ? "" : ` · −${sum.nilai} pts`
                      }`
                    : env === "All"
                      ? "No findings yet"
                      : `No findings in ${stage} yet`}
                </p>
                <button
                  type="button"
                  onClick={() => setScoreOpen(true)}
                  className="mt-2 inline-flex items-center gap-1 rounded-full border border-white/40 bg-white/15 px-3 py-1 text-xs font-semibold"
                  data-testid="mobile-score-details"
                >
                  View details
                  <ArrowRight size={12} weight="bold" />
                </button>
              </div>
            </div>

            <h2 className="text-base font-bold text-slate-900">Findings</h2>
            <div className="-mt-2 grid grid-cols-4 items-stretch gap-2">
              <Stat
                label="Open"
                value={(counts.open || 0) + (counts.reopened || 0)}
                valueClass="text-red-700"
                icon={<Warning size={14} weight="fill" />}
                iconClass="text-red-500"
              />
              <Stat
                label="In fix"
                value={counts.infix || 0}
                valueClass="text-amber-700"
                icon={<Wrench size={14} weight="fill" />}
                iconClass="text-amber-500"
              />
              <Stat
                label="Ready to retest"
                value={counts.ready || 0}
                valueClass="text-orange-600"
                icon={<ShieldCheck size={14} weight="fill" />}
                iconClass="text-orange-500"
              />
              <Stat
                label="Closed"
                value={counts.closed || 0}
                valueClass="text-green-700"
                icon={<CheckCircle size={14} weight="fill" />}
                iconClass="text-green-500"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  To Retest
                </h2>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {toRetest.length}
                </span>
              </div>
              {toRetest.length === 0 ? (
                <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
                  <ClipboardText
                    size={40}
                    weight="light"
                    className="shrink-0 text-slate-400"
                  />
                  <div>
                    <div className="font-bold text-slate-900">
                      All caught up
                    </div>
                    <p className="text-sm text-slate-500">
                      Nothing is waiting for retest.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {toRetest.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-xl border-2 border-orange-400 bg-white p-3"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>
                          {f.bug_ref} · {project.code || project.name}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                          ● Ready to retest
                        </span>
                      </div>
                      <div className="mt-1.5 font-semibold text-slate-900">
                        {f.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className={pill(f)}>
                          {QA_KATEGORI_LABEL[f.kategori] || f.kategori}
                        </span>
                        <span>{envLabel(f.environment)}</span>
                      </div>
                      <div className="mt-1.5 text-xs text-slate-500">
                        {f.check_by_name || "Developer"} · fixed{" "}
                        {timeAgo(dateOf(f.check_at))}
                      </div>
                      <Button
                        className="mt-3 w-full"
                        onClick={() => setRetestFor(f)}
                      >
                        {canRetest ? "Retest now" : "View"}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <ScoreBreakdown
        open={scoreOpen}
        onOpenChange={setScoreOpen}
        findings={shown}
        onOpenTicket={(id) => navigate(`/m/tiket/${id}`)}
      />

      <Sheet open={picking} onOpenChange={setPicking}>
        <SheetContent
          side="bottom"
          className="max-h-[80dvh] overflow-y-auto rounded-t-2xl"
        >
          <SheetHeader className="text-left">
            <SheetTitle>Select application</SheetTitle>
            <SheetDescription>
              Score and findings follow this application.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-3 space-y-1">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pickProject(p.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${
                  p.id === project?.id ? "bg-blue-50" : "hover:bg-slate-50"
                }`}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white"
                  style={{ backgroundColor: p.color || "#2563EB" }}
                >
                  {p.code || p.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="text-sm font-medium text-slate-900">
                  {p.name}
                </span>
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet
        open={Boolean(retestFor)}
        onOpenChange={(next) => !next && setRetestFor(null)}
      >
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] overflow-y-auto rounded-t-2xl"
        >
          {retestFor && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle>{retestFor.title}</SheetTitle>
                <SheetDescription>
                  {retestFor.bug_ref} ·{" "}
                  {QA_KATEGORI_LABEL[retestFor.kategori] || retestFor.kategori}{" "}
                  ·{" "}
                  {envLabel(retestFor.environment)}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-3 space-y-3 text-sm">
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Finding log
                  </div>
                  <p className="mt-1 whitespace-pre-line text-slate-800">
                    {splitLog(retestFor.description).original}
                  </p>
                  <div className="mt-2">
                    <LogMessages messages={splitLog(retestFor.description).messages} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {retestFor.reported_by_name || "—"}
                  </p>
                  {canAskReporter(retestFor, user?.role) && (
                    <button
                      type="button"
                      className="mt-2 text-sm font-semibold text-blue-600"
                      onClick={() => navigate(`/m/tiket/${retestFor.id}`)}
                    >
                      Ask reporter
                    </button>
                  )}
                </div>
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Developer response
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {retestFor.check_by_name || "—"} ·{" "}
                    {timeAgo(dateOf(retestFor.check_at))}
                  </p>
                </div>
                {canRetest && (
                  <RetestActions
                    key={retestFor.id}
                    busy={busy}
                    onRetest={retest}
                  />
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
