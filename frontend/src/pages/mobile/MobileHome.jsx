import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CaretDown } from "@phosphor-icons/react";
import {
  fetchProjects,
  fetchQaFindings,
  fetchQaPeriods,
  updateQaFinding,
} from "@/lib/api";
import { QA_DEVELOPER_ROLES, QA_KATEGORI_TONE, QA_TONE } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { dateOf, statusOf, summarizeProject } from "@/lib/qaScore";
import { Button } from "@/components/ui/button";
import RetestActions from "@/components/mobile/RetestActions";
import ScoreBreakdown from "@/components/mobile/ScoreBreakdown";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const PROJECT_KEY = "qa-mobile-project";

function timeAgo(date) {
  if (!date) return "";
  const minutes = Math.max(
    0,
    Math.round((Date.now() - date.getTime()) / 60000),
  );
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} mnt lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.floor(hours / 24)} hari lalu`;
}

function Stat({ label, value, valueClass }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-2xl font-semibold tabular-nums ${valueClass}`}>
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
  const [scoreOpen, setScoreOpen] = useState(false);
  const [retestFor, setRetestFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const canRetest = !QA_DEVELOPER_ROLES.includes(user?.role);

  const load = async () => {
    try {
      const [findingRows, projectRows, periodRows] = await Promise.all([
        fetchQaFindings(),
        fetchProjects(),
        fetchQaPeriods(),
      ]);
      setFindings(findingRows);
      setProjects(projectRows.filter((p) => p.status !== "Archived"));
      setPeriods(periodRows);
      setError("");
    } catch (requestError) {
      setError(
        requestError?.response?.data?.detail || "Data tidak bisa dimuat.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const project = projects.find((p) => p.id === projectId) || projects[0];
  const uat = project
    ? periods.find(
        (p) =>
          p.project_id === project.id &&
          p.status === "Active" &&
          p.environment === "Testing",
      )
    : undefined;
  const uatFindings = uat
    ? findings.filter((f) => f.qa_period_id === uat.id)
    : [];
  const sum = summarizeProject(uatFindings);
  const counts = uatFindings.reduce((acc, f) => {
    const key = statusOf(f).key;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const rawDays = uat?.end_date
    ? Math.ceil((new Date(uat.end_date).getTime() - Date.now()) / 86400000)
    : NaN;
  const daysLeft = Number.isNaN(rawDays) ? null : rawDays;

  const toRetest = project
    ? findings
        .filter(
          (f) => f.project_id === project.id && statusOf(f).key === "ready",
        )
        .sort(
          (a, b) =>
            (dateOf(b.check_at)?.getTime() || 0) -
            (dateOf(a.check_at)?.getTime() || 0),
        )
    : [];

  const pickProject = (id) => {
    setProjectId(id);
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
          ? "Temuan ditutup"
          : value === "NOK"
            ? "Temuan dibuka kembali"
            : "Status retest disimpan",
      );
      setRetestFor(null);
      await load();
    } catch (requestError) {
      toast.error(requestError?.response?.data?.detail || "Gagal menyimpan.");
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
  const today = new Date().toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const pill = (f) =>
    `rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
      QA_TONE[QA_KATEGORI_TONE[f.kategori]] || QA_TONE.gray
    }`;

  return (
    <div className="pb-6" data-testid="mobile-home">
      <header className="flex items-center justify-between bg-white px-4 pb-4 pt-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Halo, {firstName}
          </h1>
          <p className="text-xs text-slate-500">
            {user?.role || "—"} · {today}
          </p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
          {initials}
        </div>
      </header>

      <div className="space-y-4 px-4 pt-4">
        {error && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {error}
          </div>
        )}
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Memuat…</p>
        ) : !project ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Belum ada aplikasi.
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
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-slate-900">
                  {project.name}
                </span>
                <span className="block text-xs text-slate-500">
                  {uat
                    ? `UAT aktif${
                        daysLeft === null
                          ? ""
                          : daysLeft < 0
                            ? ` · lewat ${-daysLeft} hari`
                            : ` · ${daysLeft} hari lagi`
                      }`
                    : "Belum ada UAT aktif"}
                </span>
              </span>
              <CaretDown size={16} className="text-slate-400" />
            </button>

            <div className="rounded-2xl bg-blue-600 p-4 text-white">
              <div className="flex items-center justify-between text-sm">
                <span className="opacity-90">Score aplikasi</span>
                <button
                  type="button"
                  onClick={() => setScoreOpen(true)}
                  className="text-xs font-semibold"
                >
                  Lihat rincian
                </button>
              </div>
              <div className="mt-1">
                <span className="text-5xl font-bold">{sum.score ?? "—"}</span>
                {sum.score !== null && (
                  <span className="ml-1 text-lg opacity-80">/100</span>
                )}
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/30">
                <div
                  className="h-full rounded-full bg-white"
                  style={{
                    width: `${Math.max(0, Math.min(100, sum.score ?? 0))}%`,
                  }}
                />
              </div>
              <p className="mt-2 text-xs opacity-90">
                {sum.total
                  ? `${sum.closed} dari ${sum.total} temuan selesai · −${sum.nilai} poin`
                  : "Belum ada temuan di UAT ini"}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Stat
                label="Open"
                value={(counts.open || 0) + (counts.reopened || 0)}
                valueClass="text-red-700"
              />
              <Stat
                label="Sedang diperbaiki"
                value={counts.infix || 0}
                valueClass="text-amber-700"
              />
              <Stat
                label="Siap retest"
                value={counts.ready || 0}
                valueClass="text-orange-600"
              />
              <Stat
                label="Selesai"
                value={counts.closed || 0}
                valueClass="text-green-700"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Perlu kamu retest
                </h2>
                <span className="text-xs text-slate-500">
                  {toRetest.length}
                </span>
              </div>
              {toRetest.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-sm text-slate-500">
                  Tidak ada yang menunggu retest.
                </p>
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
                        <span className={pill(f)}>{f.kategori}</span>
                        <span>{f.environment}</span>
                      </div>
                      <div className="mt-1.5 text-xs text-slate-500">
                        {f.check_by_name || "Developer"} · diperbaiki{" "}
                        {timeAgo(dateOf(f.check_at))}
                      </div>
                      <Button
                        className="mt-3 w-full"
                        onClick={() => setRetestFor(f)}
                      >
                        {canRetest ? "Retest sekarang" : "Lihat"}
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
        findings={uatFindings}
        onOpenTicket={(id) => navigate(`/m/tiket/${id}`)}
      />

      <Sheet open={picking} onOpenChange={setPicking}>
        <SheetContent
          side="bottom"
          className="max-h-[80dvh] overflow-y-auto rounded-t-2xl"
        >
          <SheetHeader className="text-left">
            <SheetTitle>Pilih aplikasi</SheetTitle>
            <SheetDescription>
              Skor dan temuan mengikuti aplikasi ini.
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
                  {retestFor.bug_ref} · {retestFor.kategori} ·{" "}
                  {retestFor.environment}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-3 space-y-3 text-sm">
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Laporan
                  </div>
                  <p className="mt-1 whitespace-pre-line text-slate-800">
                    {retestFor.description}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {retestFor.reported_by_name || "—"}
                  </p>
                </div>
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Respon developer
                  </div>
                  <p className="mt-1 whitespace-pre-line text-slate-800">
                    {retestFor.check_note || "—"}
                  </p>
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
