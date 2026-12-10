import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  createQaFinding,
  deleteQaAttachment,
  deleteQaFinding,
  fetchQaAttachmentObjectUrl,
  fetchQaAttachments,
  closeQaPeriod,
  createQaPeriod,
  fetchQaProjects,
  fetchQaPeriods,
  fetchQaFindings,
  updateQaFinding,
  uploadQaAttachments,
} from "@/lib/api";
import {
  QA_CHECK_STATUSES,
  QA_CHECK_TONE,
  qaCanDev,
  qaCanTest,
  qaCanRetest,
  QA_ENVIRONMENTS,
  QA_KATEGORI,
  QA_KATEGORI_SEVERITY,
  QA_KATEGORI_TONE,
  QA_RETEST_STATUSES,
  QA_RETEST_TONE,
  QA_TONE,
} from "@/lib/constants";
import {
  ageDaysOf,
  buildRekap,
  formatStamp,
  nilaiAkhirOf,
  nilaiAkhirTone,
  sumRekap,
  buildTimeline,
  statusOf,
  summarizeProject,
  turnOf,
} from "@/lib/qaScore";
import { useAuth } from "@/lib/AuthContext";
// import QaDashboard from "@/components/qa/QaDashboard";
import FindingDrawer from "@/components/FindingDrawer";
import TablePager, { usePagination } from "@/components/TablePager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CaretDown,
  ChartLine,
  Funnel,
  Lock,
  MagnifyingGlass,
  MicrosoftExcelLogo,
  Check,
  Paperclip,
  Plus,
  Trash,
  X,
} from "@phosphor-icons/react";

/** Sentinels: a Radix Select item cannot carry an empty value. */
const ALL = "all";
const UNANSWERED = "Belum ditanggapi";
const emptyFilters = () => ({
  pic: "",
  kategori: "",
  retest: [],
  check: "",
  turn: "",
  age: "",
  status: "",
});
const TURN_LABEL = {
  dev: "Menunggu Dev",
  "dev-working": "Dev mengerjakan",
  retest: "Menunggu Retest QA",
  reopened: "Reopened",
};
const AGE_LABEL = { "0-3": "0–3 hari", "4-7": "4–7 hari", "8+": "> 7 hari" };
const STATUS_LABELS = [
  "Open",
  "In fix",
  "Ready to retest",
  "Closed",
  "Reopened",
];

const PROJECT_STATUS_TONE = {
  Active: "bg-emerald-50 text-emerald-700",
  Paused: "bg-amber-50 text-amber-700",
  Completed: "bg-blue-50 text-blue-700",
  Archived: "bg-slate-100 text-slate-500",
};

export default function QaFindings() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const route = useParams();
  const [searchParams] = useSearchParams();
  const routeProjectId = route.projectId ? Number(route.projectId) : null;
  // The project list links in with ?env=Testing|Production so a row opens its own
  // environment already filtered. Anything else in the query is ignored.
  const routeEnvironment = QA_ENVIRONMENTS.includes(searchParams.get("env"))
    ? searchParams.get("env")
    : null;
  const [findings, setFindings] = useState([]);
  const [projects, setProjects] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [environment, setEnvironment] = useState("all");
  const [projectId, setProjectId] = useState("all");
  const [search, setSearch] = useState("");
  // A temuan is added as a row in the log and typed into there. newRow holds that
  // row until it is saved; attachFor is the temuan whose lampiran dialog is open.
  const [newRow, setNewRow] = useState(null);
  const [newRowError, setNewRowError] = useState(false);
  const [pendingFiles, setPendingFiles] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [listSearch, setListSearch] = useState("");
  const [listSegment, setListSegment] = useState("all");
  const [listSort, setListSort] = useState("score");
  const [tab, setTab] = useState("general");
  const [draft, setDraft] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [rekapOpen, setRekapOpen] = useState(false);
  const [modulOpen, setModulOpen] = useState(false);
  const [highlightId, setHighlightId] = useState(null);
  const [periodDialogOpen, setPeriodDialogOpen] = useState(false);
  const [periodProjectId, setPeriodProjectId] = useState("");
  const [periodForm, setPeriodForm] = useState({
    name: "",
    start_date: new Date().toISOString().slice(0, 10),
    end_date: "",
  });

  useEffect(() => {
    if (routeProjectId) setProjectId(String(routeProjectId));
  }, [routeProjectId]);

  useEffect(() => {
    if (routeEnvironment) setEnvironment(routeEnvironment);
  }, [routeEnvironment]);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [findingRows, projectRows, periodRows] = await Promise.all([
        fetchQaFindings(),
        fetchQaProjects(),
        fetchQaPeriods(),
      ]);
      setFindings(findingRows);
      setProjects(projectRows);
      setPeriods(periodRows);
    } catch (requestError) {
      const message =
        requestError?.response?.status === 404
          ? "The QA API is not deployed yet. Deploy the backend and run migration 013."
          : requestError?.response?.data?.detail ||
            "Could not load the QA control data.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // The log a temuan belongs to is the project the route is on.
  const currentProject = projects.find(
    (project) => project.id === routeProjectId,
  );
  const logName = currentProject?.name || "Log Temuan";
  const picTest = user?.name || "\u2014";
  const roleSebagai = user?.role || "\u2014";
  // The design splits the log in two: testers own the Pengujian columns,
  // developers own the Tindak Lanjut columns. This app's role list has no
  // "Head of IT", so nobody holds both halves at once.
  // Super Admin bisa mengisi kedua sisi.
  const canDev = qaCanDev(user?.role);
  const canTester = qaCanTest(user?.role);

  // Developers land on what is waiting for them: Open and Reopened findings.
  const devDefaultApplied = useRef(false);
  useEffect(() => {
    if (canDev && !canTester && !devDefaultApplied.current) {
      devDefaultApplied.current = true;
      setDraft((current) => ({ ...current, status: "Perlu dikerjakan" }));
      setApplied((current) => ({ ...current, status: "Perlu dikerjakan" }));
    }
  }, [canDev, canTester]);

  const projectRows = useMemo(() => {
    const grouped = new Map();
    periods.forEach((period) => {
      if (period.status !== "Active") return;
      const key = `${period.project_id}:${period.environment}`;
      grouped.set(key, period);
    });
    return projects
      .filter((project) => project.status !== "Archived")
      .map((project) => ({
        project,
        testing: grouped.get(`${project.id}:Testing`),
        production: grouped.get(`${project.id}:Production`),
      }));
  }, [periods, projects]);

  const openProject = (id, env) =>
    navigate(env ? `/quality/${id}?env=${env}` : `/quality/${id}`);

  /**
   * Adding a temuan opens a row in the log rather than a dialog, so it is typed
   * where it will be read. The checks that used to guard the dialog guard the row
   * instead: there is no point typing a temuan that cannot be filed.
   */
  const startNewRow = () => {
    if (!canTester) {
      toast.error("Hanya sisi tester yang bisa menambah temuan.");
      return;
    }
    if (!currentProject) {
      toast.error("Pilih project lebih dulu.");
      return;
    }
    if (!currentProject.qa_controller_ids?.length) {
      toast.error(`Assign a QA controller to ${currentProject.name} first.`);
      return;
    }
    const hasUat = periods.some(
      (item) =>
        item.project_id === currentProject.id &&
        item.environment === "Testing" &&
        item.status === "Active",
    );

    const env =
      environment !== "all" ? environment : hasUat ? "Testing" : "Production";

    const period = periods.find(
      (item) =>
        item.project_id === currentProject.id &&
        item.environment === env &&
        item.status === "Active",
    );
    if (!period) {
      toast.error(
        `Start a ${env === "Testing" ? "UAT" : "Production"} period for ${currentProject.name} first.`,
      );
      return;
    }
    setNewRowError(false);
    setNewRow({
      title: "",
      description: "",
      kategori: "Minor",
      environment: env,
      qa_period_id: period.id,
    });
  };

  const saveNewRow = async () => {
    if (!newRow.title.trim() || !newRow.description.trim()) {
      setNewRowError(true);
      return;
    }
    setNewRowError(false);
    try {
      const created = await createQaFinding({
        project_id: currentProject.id,
        qa_controller_id: currentProject.qa_controller_ids[0],
        qa_period_id: newRow.qa_period_id,
        environment: newRow.environment,
        title: newRow.title.trim(),
        description: newRow.description.trim(),
        kategori: newRow.kategori,
        severity: QA_KATEGORI_SEVERITY[newRow.kategori] || "Medium",
      });
      setNewRow(null);
      toast.success(`Temuan baru ditambahkan ke ${logName}`);
      if (pendingFiles.length) {
        try {
          if (!created?.id) throw new Error("no id");
          await uploadQaAttachments(created.id, pendingFiles, user?.id);
        } catch {
          toast.error(
            "Temuan tersimpan, tetapi lampiran gagal diunggah. Tambahkan lagi dari drawer.",
          );
        }
      }
      setPendingFiles([]);
      await load();
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Temuan gagal disimpan.",
      );
    }
  };

  const remove = async (finding) => {
    if (!window.confirm(`Delete ${finding.bug_ref} – ${finding.title}?`))
      return;
    try {
      await deleteQaFinding(finding.id);
      toast.success(`${finding.bug_ref} deleted`);
      await load();
    } catch {
      toast.error("Could not delete finding.");
    }
  };

  const startPeriod = (project) => {
    setPeriodProjectId(String(project.id));
    setPeriodForm({
      name: `UAT ${new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })}`,
      start_date: new Date().toISOString().slice(0, 10),
      end_date: "",
    });
    setPeriodDialogOpen(true);
  };

  const savePeriod = async () => {
    if (!periodProjectId || !periodForm.start_date || !periodForm.end_date) {
      toast.error("Project, start date, and end date are required.");
      return;
    }
    try {
      await createQaPeriod({
        project_id: Number(periodProjectId),
        environment: "Testing",
        ...periodForm,
      });
      toast.success("UAT period started");
      setPeriodDialogOpen(false);
      await load();
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Could not start UAT period.",
      );
    }
  };

  const closePeriod = async (period) => {
    if (
      !window.confirm(
        `Close ${period.name}? New findings will no longer be added to this UAT period.`,
      )
    )
      return;
    try {
      await closeQaPeriod(period.id);
      toast.success("UAT period closed");
      await load();
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Could not close UAT period.",
      );
    }
  };

  const periodDialog = (
    <Dialog open={periodDialogOpen} onOpenChange={setPeriodDialogOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Start UAT period</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Project">
            <Filter
              value={periodProjectId}
              onChange={setPeriodProjectId}
              options={projects.map((project) => [
                String(project.id),
                project.name,
              ])}
            />
          </Field>
          <Field label="Period name">
            <Input
              value={periodForm.name}
              onChange={(event) =>
                setPeriodForm({ ...periodForm, name: event.target.value })
              }
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Start date">
              <Input
                type="date"
                value={periodForm.start_date}
                onChange={(event) =>
                  setPeriodForm({
                    ...periodForm,
                    start_date: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="Planned close">
              <Input
                type="date"
                value={periodForm.end_date}
                onChange={(event) =>
                  setPeriodForm({ ...periodForm, end_date: event.target.value })
                }
              />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPeriodDialogOpen(false)}>
            Cancel
          </Button>
          <Button onClick={savePeriod}>Start UAT period</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  // The log is every finding for this project in the chosen environment, in the
  // order they were logged. Row numbers come from this list, so neither filtering
  // nor an edit renumbers a temuan — which is why this sorts by id and not by
  // found_at, a column that moves when the Log Temuan text is edited.
  const logFindings = useMemo(
    () =>
      findings
        .filter(
          (finding) =>
            finding.project_id === routeProjectId &&
            (environment === "all" || finding.environment === environment),
        )
        .sort((a, b) => a.id - b.id)
        .map((finding, index) => ({ finding, no: index + 1 })),
    [environment, findings, routeProjectId],
  );

  const picOptions = useMemo(() => {
    const names = [];
    logFindings.forEach(({ finding }) => {
      if (finding.reported_by_name && !names.includes(finding.reported_by_name))
        names.push(finding.reported_by_name);
    });
    return names;
  }, [logFindings]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return logFindings.filter(({ finding }) => {
      if (applied.pic && finding.reported_by_name !== applied.pic) return false;
      if (applied.kategori && finding.kategori !== applied.kategori)
        return false;
      if (
        applied.retest.length &&
        !applied.retest.includes(finding.retest_status)
      )
        return false;
      if (applied.check === UNANSWERED && finding.check_status) return false;
      if (
        applied.check &&
        applied.check !== UNANSWERED &&
        finding.check_status !== applied.check
      )
        return false;
      if (applied.status) {
        const key = statusOf(finding).key;
        if (applied.status === "Perlu dikerjakan") {
          if (key !== "open" && key !== "reopened") return false;
        } else if (statusOf(finding).label !== applied.status) return false;
      }
      if (applied.turn && turnOf(finding)?.key !== applied.turn) return false;
      if (applied.age) {
        const open = ["NOK", "Blm Retest"].includes(finding.retest_status);
        const days = ageDaysOf(finding);
        if (!open || days == null) return false;
        const bucket = days <= 3 ? "0-3" : days <= 7 ? "4-7" : "8+";
        if (bucket !== applied.age) return false;
      }
      if (
        needle &&
        !`${finding.bug_ref} ${finding.title} ${finding.description || ""}`
          .toLowerCase()
          .includes(needle)
      )
        return false;
      return true;
    });
  }, [applied, logFindings, search]);

  const rekap = useMemo(
    () => buildRekap(logFindings.map(({ finding }) => finding)),
    [logFindings],
  );
  const rekapTotal = useMemo(() => sumRekap(rekap), [rekap]);
  const nilaiAkhir = nilaiAkhirOf(rekapTotal.nilai);
  const nilaiAkhirClass = nilaiAkhirTone(nilaiAkhir);

  const pending = useMemo(
    () =>
      logFindings.filter(
        ({ finding }) =>
          !finding.check_status && finding.retest_status !== "OK",
      ),
    [logFindings],
  );

  // ---- Project list (/quality): one row per project, numbers from its active UAT.
  const projectSummaries = useMemo(() => {
    const active = new Map();
    periods.forEach((period) => {
      if (period.status === "Active")
        active.set(`${period.project_id}:${period.environment}`, period);
    });
    return projects
      .filter((project) => project.status !== "Archived")
      .map((project) => {
        const testing = active.get(`${project.id}:Testing`);
        const sum = summarizeProject(
          testing ? findings.filter((f) => f.qa_period_id === testing.id) : [],
        );
        const prodOpen = findings.filter(
          (f) =>
            f.project_id === project.id &&
            f.environment === "Production" &&
            statusOf(f).key !== "closed",
        ).length;
        return { project, testing, sum, prodOpen };
      });
  }, [findings, periods, projects]);

  const listCounts = useMemo(
    () => ({
      all: projectSummaries.length,
      uat: projectSummaries.filter((r) => r.testing).length,
      findings: projectSummaries.filter((r) => r.sum.total > 0).length,
      none: projectSummaries.filter((r) => !r.testing).length,
    }),
    [projectSummaries],
  );

  const listRows = useMemo(() => {
    const needle = listSearch.trim().toLowerCase();
    const rows = projectSummaries.filter((row) => {
      if (
        needle &&
        !`${row.project.name} ${row.project.code || ""}`
          .toLowerCase()
          .includes(needle)
      )
        return false;
      if (listSegment === "uat") return Boolean(row.testing);
      if (listSegment === "findings") return row.sum.total > 0;
      if (listSegment === "none") return !row.testing;
      return true;
    });
    const byName = (a, b) => a.project.name.localeCompare(b.project.name);
    return rows.sort((a, b) => {
      if (listSort === "open") return b.sum.open - a.sum.open || byName(a, b);
      if (listSort === "name") return byName(a, b);
      const sa = a.sum.score;
      const sb = b.sum.score;
      if (sa === null && sb === null) return byName(a, b);
      if (sa === null) return 1;
      if (sb === null) return -1;
      return sa - sb || byName(a, b);
    });
  }, [projectSummaries, listSearch, listSegment, listSort]);

  const projectPager = usePagination(
    listRows,
    `${listSearch}|${listSegment}|${listSort}`,
  );
  const findingPager = usePagination(
    visible,
    `${routeProjectId}|${environment}|${search}|${JSON.stringify(applied)}`,
  );

  const listCards = useMemo(() => {
    const running = projectSummaries.filter((r) => r.testing);
    const scored = running.filter((r) => r.sum.score !== null);
    return {
      running: running.length,
      open: running.reduce((n, r) => n + r.sum.open, 0),
      ready: running.reduce((n, r) => n + r.sum.ready, 0),
      scored: scored.length,
      avg: scored.length
        ? Math.round(
            scored.reduce((n, r) => n + r.sum.score, 0) / scored.length,
          )
        : null,
      lowest: scored.length
        ? Math.min(...scored.map((r) => r.sum.score))
        : null,
    };
  }, [projectSummaries]);

  const exportProjects = () => {
    const flat = (value) =>
      String(value ?? "")
        .replace(/\s*\n\s*/g, " ")
        .trim();
    const cell = (value) => `"${flat(value).replace(/"/g, '""')}"`;
    const columns = [
      "Project",
      "UAT",
      "Closed",
      "Total",
      "Open",
      "Score",
      "Prod open",
    ];
    const rows = listRows.map(({ project, testing, sum, prodOpen }) =>
      [
        project.name,
        testing
          ? `${testing.start_date} – ${testing.end_date || "open"}`
          : "No UAT",
        sum.closed,
        sum.total,
        sum.open,
        sum.score ?? "",
        prodOpen,
      ]
        .map(cell)
        .join(","),
    );
    const csv = [columns.map(cell).join(","), ...rows].join("\r\n");
    const url = URL.createObjectURL(
      new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "qa-bug-control.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  if (routeProjectId && !loading && !error && !currentProject)
    return <Navigate to="/quality" replace />;

  if (!routeProjectId) {
    const KATEGORI_ORDER = [
      "Fatal",
      "Mayor",
      "Minor",
      "Kosmetik",
      "Usulan",
      "Data",
    ];
    const breakdown = (sum) =>
      [
        ...KATEGORI_ORDER.filter((k) => sum.byKategori[k]).map(
          (k) => `${sum.byKategori[k]} ${k.toLowerCase()}`,
        ),
        sum.reopened ? `${sum.reopened} reopened` : null,
      ]
        .filter(Boolean)
        .join(" · ");
    const segments = [
      ["all", `Semua (${listCounts.all})`],
      ["uat", `UAT aktif (${listCounts.uat})`],
      ["findings", `Ada temuan (${listCounts.findings})`],
      ["none", `Belum UAT (${listCounts.none})`],
    ];
    return (
      <div className="space-y-5" data-testid="qa-project-list">
        <section className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold leading-8 text-slate-900">
              QA &amp; Bug Control
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Projects with an active UAT and open findings appear first.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={exportProjects}
            data-testid="qa-export-projects"
          >
            Export
          </Button>
        </section>

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ScoreTile
            label="UAT running"
            value={listCards.running}
            hint={`of ${listCounts.all} projects`}
          />
          <ScoreTile
            label="Open findings"
            value={listCards.open}
            valueClass="text-red-700"
            hint="across all UAT"
          />
          <ScoreTile
            label="Ready to retest"
            value={listCards.ready}
            valueClass="text-amber-700"
            hint="waiting for QA"
          />
          <ScoreTile
            label="Avg score"
            value={listCards.avg ?? "—"}
            valueClass={
              listCards.avg === null
                ? "text-slate-400"
                : nilaiAkhirTone(listCards.avg)
            }
            hint={
              listCards.avg === null
                ? "belum ada UAT dinilai"
                : `${listCards.scored} UAT dinilai · terendah ${listCards.lowest}`
            }
          />
        </section>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-[240px] max-w-full">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <Input
              value={listSearch}
              onChange={(event) => setListSearch(event.target.value)}
              placeholder="Cari project…"
              className="pl-9"
              data-testid="qa-project-search"
            />
          </div>
          <div className="flex flex-wrap rounded-lg bg-slate-100 p-1">
            {segments.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setListSegment(key)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  listSegment === key
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <div className="w-[210px]">
            <Filter
              value={listSort}
              onChange={setListSort}
              options={[
                ["score", "Urutkan: Score terendah"],
                ["open", "Urutkan: Open terbanyak"],
                ["name", "Urutkan: Nama"],
              ]}
            />
          </div>
        </div>

        {error ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
            {error}
          </div>
        ) : loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
            Loading project QA state…
          </div>
        ) : projectSummaries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
            <div className="font-semibold text-slate-800">
              No projects under QA control
            </div>
            <div className="mt-1 text-sm text-slate-500">
              Archived projects are left out of this list.
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[56rem] text-[13px]">
                <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Project</th>
                    <th className="px-3 py-2.5 font-semibold">UAT Period</th>
                    <th className="px-3 py-2.5 font-semibold">Progress</th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Open findings
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Score
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Prod open
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {listRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-10 text-center text-sm text-slate-500"
                      >
                        Tidak ada project yang cocok.
                      </td>
                    </tr>
                  )}
                  {projectPager.pageRows.map(
                    ({ project, testing, sum, prodOpen }) => {
                      const rawDays = testing?.end_date
                        ? Math.ceil(
                            (new Date(testing.end_date).getTime() -
                              Date.now()) /
                              86400000,
                          )
                        : NaN;
                      const daysLeft = Number.isNaN(rawDays) ? null : rawDays;
                      const pct = sum.total
                        ? Math.round((sum.closed / sum.total) * 100)
                        : 0;
                      return (
                        <tr
                          key={project.id}
                          className="hover:bg-slate-50/70"
                          data-testid={`qa-project-row-${project.id}`}
                        >
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => openProject(project.id)}
                              className="flex w-full min-w-0 items-center gap-2.5 text-left"
                              data-testid={`qa-project-open-${project.id}`}
                            >
                              <span
                                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded text-[9px] font-bold text-white"
                                style={{
                                  backgroundColor: project.color || "#2563EB",
                                }}
                              >
                                {project.code ||
                                  project.name.slice(0, 2).toUpperCase()}
                              </span>
                              <span className="truncate text-[13px] font-semibold text-slate-900 hover:text-blue-700">
                                {project.name}
                              </span>
                            </button>
                          </td>
                          <td className="px-3 py-2">
                            {testing ? (
                              <>
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                  Running
                                </span>
                                <div className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                                  {testing.start_date} –{" "}
                                  {testing.end_date || "open"}
                                  {daysLeft !== null && daysLeft <= 7 && (
                                    <span
                                      className={`ml-1 font-semibold ${
                                        daysLeft < 0
                                          ? "text-red-600"
                                          : "text-amber-600"
                                      }`}
                                    >
                                      ·{" "}
                                      {daysLeft < 0
                                        ? `lewat ${-daysLeft} hari`
                                        : `${daysLeft} hari lagi`}
                                    </span>
                                  )}
                                </div>
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                No UAT
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {testing ? (
                              <div className="w-[120px]">
                                <div className="text-[11px] text-slate-500">
                                  {sum.total
                                    ? `${sum.closed} of ${sum.total} closed`
                                    : "No findings yet"}
                                </div>
                                <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full rounded-full bg-blue-600"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {testing ? (
                              <>
                                <div
                                  className={`text-base font-semibold tabular-nums ${
                                    sum.open ? "text-red-700" : "text-slate-400"
                                  }`}
                                >
                                  {sum.open}
                                </div>
                                {sum.open > 0 && (
                                  <div className="text-[11px] text-slate-500">
                                    {breakdown(sum)}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {sum.score !== null ? (
                              <>
                                <div>
                                  <span
                                    className={`text-base font-semibold tabular-nums ${nilaiAkhirTone(sum.score)}`}
                                  >
                                    {sum.score}
                                  </span>{" "}
                                  <span className="text-xs text-slate-400">
                                    /100
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  −{sum.nilai} poin
                                </div>
                              </>
                            ) : testing ? (
                              <>
                                <div className="text-base text-slate-300">
                                  —
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  belum dinilai
                                </div>
                              </>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                            {prodOpen}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {testing ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-3 text-xs"
                                onClick={() =>
                                  openProject(project.id, "Testing")
                                }
                                data-testid={`qa-project-uat-${project.id}`}
                              >
                                Open findings →
                              </Button>
                            ) : canTester ? (
                              <Button
                                size="sm"
                                className="h-7 px-3 text-xs"
                                onClick={() => startPeriod(project)}
                              >
                                Start UAT
                              </Button>
                            ) : (
                              <span className="text-xs text-slate-400">
                                Belum ada UAT
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
              <TablePager {...projectPager} />
            </div>
          </div>
        )}
        {periodDialog}
      </div>
    );
  }

  const activePeriod = periods.find(
    (period) =>
      period.project_id === routeProjectId &&
      period.status === "Active" &&
      period.environment === (environment === "all" ? "Testing" : environment),
  );

  const patchFinding = async (finding, payload, message) => {
    try {
      const updated = await updateQaFinding(finding.id, payload);
      setFindings((current) =>
        current.map((item) => (item.id === finding.id ? updated : item)),
      );
      toast.success(message);
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Perubahan gagal disimpan.",
      );
    }
  };

  // Same as patchFinding, but the toast carries an Undo that sends undoPayload.
  const patchWithUndo = async (finding, payload, message, undoPayload) => {
    try {
      const updated = await updateQaFinding(finding.id, payload);
      setFindings((current) =>
        current.map((item) => (item.id === finding.id ? updated : item)),
      );
      toast.success(
        message,
        undoPayload
          ? {
              action: {
                label: "Undo",
                onClick: async () => {
                  try {
                    const back = await updateQaFinding(finding.id, undoPayload);
                    setFindings((current) =>
                      current.map((item) =>
                        item.id === finding.id ? back : item,
                      ),
                    );
                    toast.success("Perubahan dibatalkan");
                  } catch {
                    toast.error("Undo gagal.");
                  }
                },
              },
            }
          : undefined,
      );
      return true;
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Perubahan gagal disimpan.",
      );
      return false;
    }
  };

  const setFilter = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setApplied((current) => ({ ...current, [key]: value }));
  };

  const chips = [];
  if (applied.pic)
    chips.push({
      label: `PIC: ${applied.pic}`,
      clear: () => setFilter("pic", ""),
    });
  if (applied.kategori)
    chips.push({
      label: `Kategori: ${applied.kategori}`,
      clear: () => setFilter("kategori", ""),
    });
  if (
    applied.retest.length &&
    applied.retest.length < QA_RETEST_STATUSES.length
  )
    chips.push({
      label: `Status Retest: ${applied.retest.join(", ")}`,
      clear: () => setFilter("retest", []),
    });
  if (applied.check)
    chips.push({
      label: `Status Check: ${applied.check}`,
      clear: () => setFilter("check", ""),
    });

  if (applied.turn)
    chips.push({
      label: `Giliran: ${TURN_LABEL[applied.turn]}`,
      clear: () => setFilter("turn", ""),
    });
  if (applied.age)
    chips.push({
      label: `Umur: ${AGE_LABEL[applied.age]}`,
      clear: () => setFilter("age", ""),
    });

  if (applied.status)
    chips.push({
      label: `Status: ${applied.status}`,
      clear: () => setFilter("status", ""),
    });

  const exportCsv = () => {
    const columns = [
      "No",
      "Tgl Test",
      "PIC Test",
      "Menu",
      "Log Temuan",
      "Role Sebagai",
      "Kategori",
      "Tgl Retest",
      "PIC Retest",
      "Status Retest",
      "Keterangan Retest",
      "Tgl Check",
      "Status Check",
      "Keterangan Check",
      "Developer",
    ];
    const flat = (value) =>
      String(value ?? "")
        .replace(/\s*\n\s*/g, " ")
        .trim();
    const cell = (value) => `"${flat(value).replace(/"/g, '""')}"`;
    const rows = visible.map(({ finding, no }) =>
      [
        no,
        formatStamp(finding.found_at),
        finding.reported_by_name,
        finding.title,
        finding.description,
        finding.reported_by_role,
        finding.kategori,
        formatStamp(finding.retest_at),
        finding.retest_by_name,
        finding.retest_status,
        finding.retest_note,
        formatStamp(finding.check_at),
        finding.check_status,
        finding.check_note,
        finding.check_by_name,
      ]
        .map(cell)
        .join(","),
    );
    const csv = [columns.map(cell).join(","), ...rows].join("\r\n");
    // The BOM is what makes Excel open a UTF-8 CSV without mangling accents.
    const url = URL.createObjectURL(
      new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `log-temuan-${currentProject?.code || routeProjectId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const rekapDialog = (
    <Dialog open={rekapOpen} onOpenChange={setRekapOpen}>
      <DialogContent
        className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[760px]"
        data-testid="qa-rekap-dialog"
      >
        <DialogHeader className="border-b border-slate-200 px-4 py-3">
          <DialogTitle className="text-base font-semibold text-slate-900">
            Detail Rekap Aplikasi {logName}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-900">
              Tabel Rekap Total Penilaian
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[600px] text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <Th className="w-12 text-center">No</Th>
                    <Th className="text-left">Kategori</Th>
                    <Th className="text-center">OK</Th>
                    <Th className="text-center">NOK</Th>
                    <Th className="text-center">Blm Retest</Th>
                    <Th className="text-center">Confirm / Diluar Lingkup</Th>
                    <Th className="text-center">Total</Th>
                    <Th className="text-center">Total Nilai</Th>
                  </tr>
                </thead>
                <tbody>
                  {rekap.map((row) => (
                    <tr
                      key={row.kategori}
                      className="border-t border-slate-100"
                    >
                      <Td className="text-center">{row.no}</Td>
                      <Td>{row.kategori}</Td>
                      <Td className="text-center tabular-nums">{row.ok}</Td>
                      <Td className="text-center tabular-nums">{row.nok}</Td>
                      <Td className="text-center tabular-nums">{row.blm}</Td>
                      <Td className="text-center tabular-nums">{row.conf}</Td>
                      <Td className="text-center tabular-nums">{row.total}</Td>
                      <Td className="text-center tabular-nums">
                        {row.totalNilai}
                      </Td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <Td />
                    <Td>Total Keseluruhan</Td>
                    <Td className="text-center tabular-nums">
                      {rekapTotal.ok}
                    </Td>
                    <Td className="text-center tabular-nums">
                      {rekapTotal.nok}
                    </Td>
                    <Td className="text-center tabular-nums">
                      {rekapTotal.blm}
                    </Td>
                    <Td className="text-center tabular-nums">
                      {rekapTotal.conf}
                    </Td>
                    <Td className="text-center tabular-nums">
                      {rekapTotal.total}
                    </Td>
                    <Td className="text-center tabular-nums">
                      {rekapTotal.totalNilai}
                    </Td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-900">
              Tabel Penilaian
            </h4>
            <div className="max-w-[520px] overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[420px] text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <Th className="w-12 text-center">No</Th>
                    <Th className="text-left">Kategori</Th>
                    <Th className="text-center">Jumlah NOK &amp; Blm Retest</Th>
                    <Th className="text-center">Pengali</Th>
                    <Th className="text-center">Total Nilai</Th>
                  </tr>
                </thead>
                <tbody>
                  {rekap.map((row) => (
                    <tr
                      key={row.kategori}
                      className="border-t border-slate-100"
                    >
                      <Td className="text-center">{row.no}</Td>
                      <Td>{row.kategori}</Td>
                      <Td className="text-center tabular-nums">{row.open}</Td>
                      <Td className="text-center tabular-nums">
                        {row.pengali}
                      </Td>
                      <Td className="text-center tabular-nums">{row.nilai}</Td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <Td />
                    <Td>Total Nilai</Td>
                    <Td />
                    <Td />
                    <Td className="text-center tabular-nums">
                      {rekapTotal.nilai}
                    </Td>
                  </tr>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <Td />
                    <Td>Total Skor (100 − Total Nilai)</Td>
                    <Td />
                    <Td />
                    <Td
                      className={`text-center tabular-nums ${nilaiAkhirClass}`}
                    >
                      {nilaiAkhir}
                    </Td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <DialogFooter className="border-t border-slate-100 px-4 py-3">
          <Button variant="outline" onClick={() => setRekapOpen(false)}>
            Tutup Halaman
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const modulDialog = (
    <Dialog open={modulOpen} onOpenChange={setModulOpen}>
      <DialogContent
        className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[640px]"
        data-testid="qa-modul-dialog"
      >
        <DialogHeader className="border-b border-slate-200 px-4 py-3">
          <DialogTitle className="text-base font-semibold text-slate-900">
            Detail Rekap Modul General
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[520px] text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  <Th className="w-12 text-center">No</Th>
                  <Th className="text-left">Kategori</Th>
                  <Th className="text-center">OK</Th>
                  <Th className="text-center">NOK</Th>
                  <Th className="text-center">Blm Retest</Th>
                  <Th className="text-center">Confirm / Diluar Lingkup</Th>
                  <Th className="text-center">Total</Th>
                </tr>
              </thead>
              <tbody>
                {rekap.map((row) => (
                  <tr key={row.kategori} className="border-t border-slate-100">
                    <Td className="text-center">{row.no}</Td>
                    <Td>{row.kategori}</Td>
                    <Td className="text-center tabular-nums">{row.ok}</Td>
                    <Td className="text-center tabular-nums">{row.nok}</Td>
                    <Td className="text-center tabular-nums">{row.blm}</Td>
                    <Td className="text-center tabular-nums">{row.conf}</Td>
                    <Td className="text-center tabular-nums">{row.total}</Td>
                  </tr>
                ))}
                <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                  <Td />
                  <Td>Total Keseluruhan</Td>
                  <Td className="text-center tabular-nums">{rekapTotal.ok}</Td>
                  <Td className="text-center tabular-nums">{rekapTotal.nok}</Td>
                  <Td className="text-center tabular-nums">{rekapTotal.blm}</Td>
                  <Td className="text-center tabular-nums">
                    {rekapTotal.conf}
                  </Td>
                  <Td className="text-center tabular-nums">
                    {rekapTotal.total}
                  </Td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
            <p className="mb-2 text-[13px] text-amber-800">
              Terdapat <b>{pending.length}</b> temuan yang belum ditanggapi
              developer:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {pending.map((row) => (
                <button
                  key={row.finding.id}
                  type="button"
                  onClick={() => {
                    setModulOpen(false);
                    setSelectedId(row.finding.id);
                    setTab("general");
                  }}
                  className="inline-flex h-7 min-w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-2 text-[13px] font-semibold text-blue-700 hover:bg-blue-100"
                >
                  {row.no}
                </button>
              ))}
              {pending.length === 0 && (
                <span className="text-[13px] text-amber-800">
                  Semua temuan sudah ditanggapi.
                </span>
              )}
            </div>
          </div>
        </div>
        <DialogFooter className="border-t border-slate-100 px-4 py-3">
          <Button variant="outline" onClick={() => setModulOpen(false)}>
            Tutup Halaman
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const visibleFindings = visible.map(({ finding }) => finding);
  const kpi = visibleFindings.reduce((acc, finding) => {
    const key = statusOf(finding).key;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const openCount = (kpi.open || 0) + (kpi.infix || 0) + (kpi.reopened || 0);
  const closedPct = visibleFindings.length
    ? Math.round(((kpi.closed || 0) / visibleFindings.length) * 100)
    : 0;
  const rawDays = activePeriod?.end_date
    ? Math.ceil(
        (new Date(activePeriod.end_date).getTime() - Date.now()) / 86400000,
      )
    : NaN;
  const daysLeft = Number.isNaN(rawDays) ? null : rawDays;
  const drawerRow = logFindings.find(
    ({ finding }) => finding.id === selectedId,
  );

  return (
    <div className="space-y-5" data-testid="qa-page">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold leading-8 text-slate-900">
            {logName}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
            <span>
              Tahap{" "}
              <b className="text-slate-900">
                {environment === "all" ? "UAT" : environment}
              </b>
            </span>
            <span>
              Periode{" "}
              <b className="text-slate-900">
                {activePeriod
                  ? `${activePeriod.start_date} – ${activePeriod.end_date || "open"}`
                  : "belum ada periode aktif"}
              </b>
            </span>
            {daysLeft !== null && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  daysLeft < 0
                    ? "bg-red-50 text-red-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {daysLeft < 0
                  ? `lewat ${-daysLeft} hari`
                  : `${daysLeft} hari lagi`}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-xs">
              <Lock size={12} />
              Login sebagai {user?.role || "—"} —{" "}
              {canDev && canTester
                ? qaCanRetest(user?.role)
                  ? "semua kolom bisa diisi"
                  : "semua kolom bisa diisi, kecuali retest"
                : canDev
                  ? "kolom Tester hanya baca"
                  : canTester
                    ? "kolom Developer hanya baca"
                    : "hanya baca"}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv} data-testid="qa-export">
            <MicrosoftExcelLogo size={16} className="text-green-600" />
            Excel
          </Button>
          <Button
            variant="outline"
            onClick={() => setModulOpen(true)}
            data-testid="qa-open-modul"
          >
            <ChartLine size={15} />
            Rekap Modul
          </Button>
          <Button variant="outline" onClick={() => navigate("/quality")}>
            Semua proyek
          </Button>
          {canTester && activePeriod?.environment === "Testing" && (
            <Button variant="outline" onClick={() => closePeriod(activePeriod)}>
              Close UAT
            </Button>
          )}
          {canTester && (
            <Button
              onClick={() => {
                setSelectedId(null);
                startNewRow();
              }}
              data-testid="qa-add-finding"
            >
              <Plus size={16} weight="bold" />
              Tambah Temuan
            </Button>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <ScoreTile
          label="Total temuan · sesuai filter"
          value={visibleFindings.length}
          hint={`dari ${logFindings.length} di log ini`}
        />
        <ScoreTile
          label="Open"
          value={openCount}
          valueClass="text-red-700"
          hint={`${kpi.reopened || 0} reopened`}
        />
        <ScoreTile
          label="Ready to retest"
          value={kpi.ready || 0}
          valueClass="text-amber-700"
          hint="menunggu QA"
        />
        <ScoreTile
          label="Closed"
          value={kpi.closed || 0}
          valueClass="text-green-700"
          hint={`${closedPct}% selesai`}
        />
        <button
          type="button"
          onClick={() => setRekapOpen(true)}
          data-testid="qa-open-rekap"
          title="Nilai Akhir = 100 − Σ (NOK + Blm Retest) × Pengali"
          className="text-left"
        >
          <ScoreTile
            label="Nilai akhir ⓘ"
            value={nilaiAkhir}
            valueClass={nilaiAkhirClass}
            hint={`100 − ${rekapTotal.nilai} poin · Lihat detail`}
          />
        </button>
      </section>

      {/* <QaDashboard
        findings={logFindings.map(({ finding }) => finding)}
        filters={applied}
        onFilter={setFilter}
      /> */}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex rounded-lg bg-slate-100 p-1">
            {[ALL, ...QA_ENVIRONMENTS].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setEnvironment(item === ALL ? "all" : item)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  (environment === "all" ? ALL : environment) === item
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {item === ALL ? "Semua env" : item}
              </button>
            ))}
          </div>
          <div className="w-[170px]">
            <Filter
              value={applied.status || ALL}
              onChange={(value) =>
                setFilter("status", value === ALL ? "" : value)
              }
              options={[
                [ALL, "Status: Semua"],
                ["Perlu dikerjakan", "Perlu dikerjakan"],
                ...STATUS_LABELS.map((label) => [label, label]),
              ]}
            />
          </div>
          <div className="w-[160px]">
            <Filter
              value={applied.kategori || ALL}
              onChange={(value) =>
                setFilter("kategori", value === ALL ? "" : value)
              }
              options={[
                [ALL, "Kategori: Semua"],
                ...QA_KATEGORI.map((item) => [item, item]),
              ]}
            />
          </div>
          <div className="w-[150px]">
            <Filter
              value={applied.pic || ALL}
              onChange={(value) => setFilter("pic", value === ALL ? "" : value)}
              options={[
                [ALL, "PIC: Semua"],
                ...picOptions.map((name) => [name, name]),
              ]}
            />
          </div>
          <div className="flex-1" />
          <div className="relative min-w-0 max-w-[260px] flex-[1_1_200px]">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari menu atau log temuan…"
              className="pl-9"
              data-testid="qa-search"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chips.length > 0 && (
            <>
              <span className="text-xs font-medium text-slate-500">
                Filter aktif:
              </span>
              {chips.map((chip) => (
                <span
                  key={chip.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                >
                  {chip.label}
                  <button
                    type="button"
                    onClick={chip.clear}
                    aria-label={`Hapus filter ${chip.label}`}
                    className="font-bold"
                  >
                    ×
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => {
                  setDraft(emptyFilters());
                  setApplied(emptyFilters());
                }}
                className="text-xs font-medium text-red-600 underline"
              >
                Reset filter
              </button>
            </>
          )}
          <span className="ml-auto text-xs text-slate-400">
            Filter langsung diterapkan — tanpa tombol Submit
          </span>
        </div>

        {error ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
            {error}
          </div>
        ) : loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
            Memuat log temuan…
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table
              className="w-full border-collapse text-[13px]"
              data-testid="qa-log-table"
            >
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  {[
                    "No",
                    "Status",
                    "Menu",
                    "Log Temuan",
                    "Kategori",
                    "Env",
                    "Tester",
                    "Developer",
                    "Update Terakhir",
                  ].map((label) => (
                    <Th
                      key={label}
                      className="text-[11px] uppercase tracking-wider"
                    >
                      {label}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-12 text-sm text-slate-500"
                    >
                      Belum ada temuan untuk log dan filter ini.
                    </td>
                  </tr>
                )}
                {findingPager.pageRows.map(({ finding, no }) => {
                  const status = statusOf(finding);
                  const last = buildTimeline(finding)[0];
                  const picked =
                    selectedId === finding.id || highlightId === finding.id;
                  return (
                    <tr
                      key={finding.id}
                      data-testid={`qa-row-${no}`}
                      onClick={() => setSelectedId(finding.id)}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        picked ? "bg-blue-50/60" : ""
                      }`}
                    >
                      <Td className="font-semibold text-slate-900">{no}</Td>
                      <Td>
                        <Pill tone={status.tone}>● {status.label}</Pill>
                      </Td>
                      <Td className="font-semibold text-slate-900">
                        {finding.title}
                      </Td>
                      <Td>
                        <span className="line-clamp-2 whitespace-pre-line">
                          {finding.description}
                        </span>
                      </Td>
                      <Td>
                        <Pill tone={QA_KATEGORI_TONE[finding.kategori]}>
                          {finding.kategori}
                        </Pill>
                      </Td>
                      <Td className="whitespace-nowrap">
                        {finding.environment}
                      </Td>
                      <Td>{finding.reported_by_name || "—"}</Td>
                      <Td>{finding.check_by_name || "—"}</Td>
                      <Td>
                        {last ? (
                          <>
                            <div className="whitespace-pre-line tabular-nums">
                              {formatStamp(last.at.toISOString())}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {last.label}
                            </div>
                          </>
                        ) : (
                          "—"
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <TablePager {...findingPager} />
          </div>
        )}
      </div>

      <FindingDrawer
        mode={newRow ? "new" : "view"}
        open={Boolean(newRow) || Boolean(drawerRow)}
        onClose={() => {
          setNewRow(null);
          setNewRowError(false);
          setPendingFiles([]);
          setSelectedId(null);
        }}
        finding={drawerRow?.finding}
        no={drawerRow?.no}
        canTester={canTester}
        canDev={canDev}
        userName={user?.name}
        userRole={user?.role}
        onPatch={patchWithUndo}
        onDelete={remove}
        actorId={user?.id}
        onAttachmentsChanged={load}
        pendingFiles={pendingFiles}
        setPendingFiles={setPendingFiles}
        newRow={newRow}
        setNewRow={setNewRow}
        newRowError={newRowError}
        onSaveNew={saveNewRow}
      />

      {rekapDialog}
      {modulDialog}
      {periodDialog}
    </div>
  );
}

function Filter({ value, onChange, options, placeholder, className = "" }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={`min-w-0 ${className}`}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map(([optionValue, label]) => (
          <SelectItem key={optionValue} value={optionValue}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Field({ label, children }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </Label>
      {children}
    </div>
  );
}

function Th({ className = "", children, ...props }) {
  return (
    <th
      className={`px-3 py-3 text-left align-bottom text-[13px] font-medium ${className}`}
      {...props}
    >
      {children}
    </th>
  );
}

function Td({ className = "", children, colSpan }) {
  return (
    <td
      colSpan={colSpan}
      className={`border-t border-slate-100 px-3 py-3 align-top text-[13px] leading-[19px] text-slate-700 [overflow-wrap:anywhere] ${className}`}
    >
      {children}
    </td>
  );
}

function Pill({ tone, children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs leading-4 ${
        QA_TONE[tone] || QA_TONE.gray
      }`}
    >
      {children}
    </span>
  );
}

function AccessPill({ on, children }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs leading-4 ${
        on
          ? QA_TONE.green
          : "border-slate-200 bg-slate-100 text-slate-500 line-through"
      }`}
    >
      {children}
    </span>
  );
}

function ScoreTile({ label, value, valueClass = "text-slate-900", hint }) {
  return (
    <div className="rounded-xl border border-slate-200 px-3.5 py-3">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div
        className={`text-2xl font-semibold leading-8 tabular-nums ${valueClass}`}
      >
        {value}
      </div>
      {hint && <div className="text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}

/**
 * The status cells are pills you can change. A native select keeps the keyboard
 * and screen-reader behaviour for free; the tone classes give it the pill look.
 */
function StatusSelect({ value, tone, options, onChange, placeholder, testId }) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      data-testid={testId}
      className={`w-full cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium outline-none ${
        QA_TONE[tone] || QA_TONE.gray
      }`}
    >
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

/** Status Retest is the one filter that takes several values at once. */
function RetestMultiSelect({ values, onChange }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (!box.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const allOn = values.length === QA_RETEST_STATUSES.length;
  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        data-testid="qa-filter-retest"
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
      >
        <span className="truncate">
          {values.length === 0 || allOn ? "Semua Status" : values.join(", ")}
        </span>
        <CaretDown size={16} className="shrink-0 text-slate-400" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 max-h-[300px] w-full min-w-max overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          <button
            type="button"
            onClick={() => onChange(allOn ? [] : [...QA_RETEST_STATUSES])}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
          >
            <Box on={allOn} />
            Select All
          </button>
          {QA_RETEST_STATUSES.map((option) => {
            const on = values.includes(option);
            return (
              <button
                key={option}
                type="button"
                onClick={() =>
                  onChange(
                    on
                      ? values.filter((item) => item !== option)
                      : [...values, option],
                  )
                }
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <Box on={on} />
                {option}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Box({ on }) {
  return (
    <span
      className={`inline-flex h-4 w-4 flex-none items-center justify-center rounded border ${
        on
          ? "border-blue-600 bg-blue-600 text-white"
          : "border-slate-300 bg-white"
      }`}
    >
      {on && "✓"}
    </span>
  );
}

/**
 * A cell you type straight into. The log's two free-text columns are edited in
 * place — no edit button, no dialog — so the textarea is always live and commits
 * when it loses focus. Escape puts the original text back.
 */
function InlineText({
  value,
  onSave,
  placeholder,
  rows = 2,
  testId,
  ariaLabel,
  multiline = true,
  live = false,
  autoFocus = false,
}) {
  const [text, setText] = useState(value ?? "");
  const [dirty, setDirty] = useState(false);
  // A save from elsewhere should appear here, but never overwrite what is
  // currently being typed.
  useEffect(() => {
    if (!dirty) setText(value ?? "");
  }, [value, dirty]);
  const commit = () => {
    if (!dirty) return;
    setDirty(false);
    if ((value ?? "") !== text) onSave(text);
  };
  // A saved row commits on blur, one network call per edit. The unsaved draft row
  // reports every keystroke instead, so its Simpan button never races the blur.
  const shared = {
    value: text,
    placeholder,
    autoFocus,
    "aria-label": ariaLabel,
    "data-testid": testId,
    onChange: (event) => {
      setText(event.target.value);
      if (live) onSave(event.target.value);
      else setDirty(true);
    },
    onBlur: live ? undefined : commit,
    onKeyDown: (event) => {
      if (event.key === "Escape") {
        setText(value ?? "");
        setDirty(false);
        event.currentTarget.blur();
      }
      if (!multiline && event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.blur();
      }
    },
    className:
      "w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] leading-[19px] text-slate-700 placeholder:text-slate-400 hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100",
  };
  return multiline ? (
    <textarea
      rows={rows}
      {...shared}
      className={`${shared.className} resize-y`}
    />
  ) : (
    <input type="text" {...shared} />
  );
}

const fileSize = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * The one dialog the log still has. Every field is edited in its row now, so this
 * is only the lampiran: a temuan's screenshots and recordings.
 */
// lampiran dialog kgk kepake
function LampiranDialog({ finding, no, canEdit, actorId, onClose, onChanged }) {
  const [rows, setRows] = useState([]);
  const [previews, setPreviews] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let live = true;
    const made = [];
    setLoading(true);
    setProblem("");
    fetchQaAttachments(finding.id)
      .then(async (list) => {
        if (!live) return;
        setRows(list);
        const urls = {};
        for (const row of list) {
          if (!String(row.content_type || "").startsWith("image/")) continue;
          try {
            const url = await fetchQaAttachmentObjectUrl(row.id);
            urls[row.id] = url;
            made.push(url);
          } catch {
            // A thumbnail that will not load is not worth failing the dialog for.
          }
        }
        if (live) setPreviews(urls);
      })
      .catch((requestError) => {
        if (live)
          setProblem(
            requestError?.response?.data?.detail || "Lampiran gagal dimuat.",
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [finding.id, reloadKey]);

  const upload = async (files) => {
    if (!files?.length) return;
    setBusy(true);
    setProblem("");
    try {
      await uploadQaAttachments(finding.id, files, actorId);
      setReloadKey((current) => current + 1);
      onChanged?.();
      toast.success("Lampiran diunggah");
    } catch (requestError) {
      setProblem(requestError?.response?.data?.detail || "Unggah gagal.");
    } finally {
      setBusy(false);
    }
  };

  const drop = async (attachmentId) => {
    setBusy(true);
    setProblem("");
    try {
      await deleteQaAttachment(attachmentId);
      setReloadKey((current) => current + 1);
      onChanged?.();
    } catch (requestError) {
      setProblem(
        requestError?.response?.data?.detail || "Hapus lampiran gagal.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]"
        data-testid="qa-lampiran-dialog"
      >
        <DialogHeader className="border-b border-slate-200 px-4 py-3">
          <DialogTitle className="text-base font-semibold text-slate-900">
            Lampiran — baris {no} · {finding.title}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <p className="text-sm text-slate-400">Memuat lampiran…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada lampiran.</p>
          ) : (
            <ul className="space-y-2">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 p-2"
                >
                  {previews[row.id] ? (
                    <img
                      src={previews[row.id]}
                      alt={row.name}
                      className="h-12 w-12 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-400">
                      <Paperclip size={18} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-slate-800">
                      {row.name}
                    </span>
                    <span className="text-xs text-slate-500">
                      {fileSize(row.size)}
                    </span>
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => drop(row.id)}
                      disabled={busy}
                      aria-label={`Hapus ${row.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash size={15} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-slate-300 p-3 text-[13px] text-slate-500 hover:border-blue-300 hover:text-blue-700">
              <Paperclip size={18} />
              {busy
                ? "Mengunggah…"
                : "Lampirkan screenshot / rekaman (PNG, JPEG, GIF, WEBP, PDF — maks 10 MB)"}
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
                disabled={busy}
                data-testid="qa-lampiran-input"
                onChange={(event) => {
                  upload(event.target.files);
                  event.target.value = "";
                }}
                className="hidden"
              />
            </label>
          )}
          {problem && <p className="text-xs text-red-600">{problem}</p>}
        </div>
        <DialogFooter className="border-t border-slate-100 px-4 py-3">
          <Button variant="outline" onClick={onClose}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// tandain EnvCell kgk kepake
// function EnvCell({ label, period, detail, onSelect, testId }) {
//   return (
//     <button
//       type="button"
//       onClick={onSelect}
//       data-testid={testId}
//       aria-label={`Open ${label} findings`}
//       className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-blue-50"
//     >
//       <span
//         className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
//           period
//             ? "bg-emerald-50 text-emerald-700"
//             : "bg-slate-100 text-slate-500"
//         }`}
//       >
//         <span
//           className={`h-1.5 w-1.5 rounded-full ${
//             period ? "bg-emerald-500" : "bg-slate-400"
//           }`}
//         />
//         {period ? "Active" : "Not active"}
//       </span>
//       <span className="truncate text-xs text-slate-500">{detail}</span>
//     </button>
//   );
// }
