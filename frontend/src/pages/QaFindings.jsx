import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  askReporter,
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
  fetchTeam,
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
  envLabel,
  QA_KATEGORI,
  QA_KATEGORI_LABEL,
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
  turnCounts,
  turnOf,
} from "@/lib/qaScore";
import { useAuth } from "@/lib/AuthContext";
// import QaDashboard from "@/components/qa/QaDashboard";
import FindingDrawer from "@/components/FindingDrawer";
import KpiCell from "@/components/KpiCell";
import ProjectSummaryDialog, {
  PersonStack,
  dateOf,
} from "@/components/qa/ProjectSummaryDialog";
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
  ArrowLeft,
  ClockCountdown,
  DownloadSimple,
  Flask,
  Gauge,
  WarningCircle,
  CheckCircle,
  ListChecks,
  Lock,
  MagnifyingGlass,
  MicrosoftExcelLogo,
  Check,
  Paperclip,
  Plus,
  Trash,
  X,
} from "@phosphor-icons/react";
import { splitLog } from "@/components/LogMessages";
import {
  hasNewReply,
  markSeen,
  seenRecord,
} from "@/components/mobile/ticketSeen";

/** Sentinels: a Radix Select item cannot carry an empty value. */
const ALL = "all";
const NO_PIC = "__no_pic";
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
  dev: "Waiting for Dev",
  "dev-working": "Dev in progress",
  retest: "Waiting for QA retest",
  reopened: "Reopened",
};
const AGE_LABEL = { "0-3": "0–3 days", "4-7": "4–7 days", "8+": "> 7 days" };
// Nilai filter status tetap bahasa Indonesia; ini label tampilannya.
const STATUS_FILTER_LABEL = { "Perlu dikerjakan": "Needs work" };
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
  const [team, setTeam] = useState([]);
  const [summaryId, setSummaryId] = useState(null);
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
  const [listPic, setListPic] = useState(ALL);
  const [tab, setTab] = useState("general");
  const [draft, setDraft] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [rekapOpen, setRekapOpen] = useState(false);
  const [modulOpen, setModulOpen] = useState(false);
  const [highlightId, setHighlightId] = useState(null);
  const [periodDialogOpen, setPeriodDialogOpen] = useState(false);
  const [periodProjectId, setPeriodProjectId] = useState("");
  const [periodEnv, setPeriodEnv] = useState("Testing");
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
      const [findingRows, projectRows, periodRows, teamRows] =
        await Promise.all([
          fetchQaFindings(),
          fetchQaProjects(),
          fetchQaPeriods(),
          fetchTeam().catch(() => []),
        ]);
      setFindings(findingRows);
      setProjects(projectRows);
      setPeriods(periodRows);
      setTeam(teamRows);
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
  const logName = currentProject?.name || "Findings log";
  const picTest = user?.name || "\u2014";
  const roleSebagai = user?.role || "\u2014";
  // The design splits the log in two: testers own the Pengujian columns,
  // developers own the Tindak Lanjut columns. This app's role list has no
  // "Head of IT", so nobody holds both halves at once.
  // Super Admin bisa mengisi kedua sisi.
  const canDev = qaCanDev(user?.role);
  const canTester = qaCanTest(user?.role);

  // ?finding=ID (dari lonceng notifikasi) membuka drawer temuan itu sekali.
  const linkedId = Number(searchParams.get("finding")) || null;
  const linkedHandled = useRef(null);
  useEffect(() => {
    if (!linkedId || linkedHandled.current === linkedId) return;
    if (!findings.some((f) => f.id === linkedId)) return;
    linkedHandled.current = linkedId;
    setSelectedId(linkedId);
  }, [linkedId, findings]);

  // Membuka temuan berarti notifikasinya sudah dibaca (lonceng dan tanda New reply).
  useEffect(() => {
    const opened = findings.find((f) => f.id === selectedId);
    if (opened && user?.id) markSeen(user.id, opened, canDev);
  }, [selectedId, findings, user?.id, canDev]);

  // Each role lands on what is waiting for them: developers on unfinished
  // findings, QA on the ones ready to retest.
  const defaultStatus =
    canDev && !canTester
      ? "Perlu dikerjakan"
      : qaCanRetest(user?.role)
        ? "Ready to retest"
        : "";
  const defaultApplied = useRef(false);
  useEffect(() => {
    if (defaultStatus && !defaultApplied.current) {
      defaultApplied.current = true;
      setDraft((current) => ({ ...current, status: defaultStatus }));
      setApplied((current) => ({ ...current, status: defaultStatus }));
    }
  }, [defaultStatus]);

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
      toast.error("Only testers can add findings.");
      return;
    }
    if (!currentProject) {
      toast.error("Pick a project first.");
      return;
    }
    if (!currentProject.qa_controller_ids?.length) {
      toast.error(`Assign a QA controller to ${currentProject.name} first.`);
      return;
    }
    const isActive = (name) =>
      periods.some(
        (item) =>
          item.project_id === currentProject.id &&
          item.environment === name &&
          item.status === "Active",
      );

    const env =
      environment !== "all"
        ? environment
        : isActive("Testing")
          ? "Testing"
          : isActive("SIT")
            ? "SIT"
            : "Production";

    const period = periods.find(
      (item) =>
        item.project_id === currentProject.id &&
        item.environment === env &&
        item.status === "Active",
    );
    if (!period) {
      toast.error(
        `Start a ${envLabel(env)} period for ${currentProject.name} first.`,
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
      period_name: period.name,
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
      // A new finding is Open, so this filter would hide it right after saving.
      if (applied.status === "Ready to retest") setFilter("status", "");
      toast.success(
        `New finding added to ${logName} · ${envLabel(newRow.environment)}`,
      );
      if (pendingFiles.length) {
        try {
          if (!created?.id) throw new Error("no id");
          await uploadQaAttachments(created.id, pendingFiles, user?.id);
        } catch {
          toast.error(
            "Finding saved, but the attachments failed to upload. Add them again from the drawer.",
          );
        }
      }
      setPendingFiles([]);
      await load();
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Could not save the finding.",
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

  const startPeriod = (project, env = "Testing") => {
    setPeriodEnv(env);
    setPeriodProjectId(String(project.id));
    setPeriodForm({
      name: `${envLabel(env)} ${new Date().toLocaleDateString("en-GB", {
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
        environment: periodEnv,
        ...periodForm,
      });
      toast.success(`${envLabel(periodEnv)} period started`);
      setPeriodDialogOpen(false);
      await load();
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail ||
          `Could not start ${envLabel(periodEnv)} period.`,
      );
    }
  };

  const closePeriod = async (period) => {
    const label = envLabel(period.environment);
    if (
      !window.confirm(
        `Close ${period.name}? New findings will no longer be added to this ${label} period.`,
      )
    )
      return;
    try {
      await closeQaPeriod(period.id);
      toast.success(`${label} period closed`);
      await load();
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail ||
          `Could not close ${label} period.`,
      );
    }
  };

  const periodDialog = (
    <Dialog open={periodDialogOpen} onOpenChange={setPeriodDialogOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Start {envLabel(periodEnv)} period</DialogTitle>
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
          <Button onClick={savePeriod}>
            Start {envLabel(periodEnv)} period
          </Button>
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
          if (!["open", "infix", "reopened"].includes(key)) return false;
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

  const teamMap = useMemo(
    () => new Map(team.map((member) => [member.id, member])),
    [team],
  );
  const picOf = (project) =>
    project.owner_id != null ? teamMap.get(project.owner_id) || null : null;

  // ---- Project list (/quality): one row per project, numbers from its active UAT.
  // Proyek arsip ikut dimuat (tab Archived), tapi tidak dihitung di KPI.
  const projectSummaries = useMemo(() => {
    const active = new Map();
    periods.forEach((period) => {
      if (period.status === "Active")
        active.set(`${period.project_id}:${period.environment}`, period);
    });
    return projects.map((project) => {
      const testing = active.get(`${project.id}:Testing`);
      const sit = active.get(`${project.id}:SIT`);
      const projectFindings = findings.filter(
        (f) => f.project_id === project.id,
      );
      // Testing findings and Progress: only the active Testing period.
      const sum = summarizeProject(
        testing ? findings.filter((f) => f.qa_period_id === testing.id) : [],
      );
      // Score: all findings of the project, every environment
      // (same as /quality/:id).
      const allSum = summarizeProject(projectFindings);
      const prodSum = summarizeProject(
        projectFindings.filter((f) => f.environment === "Production"),
      );
      const prodOpen = prodSum.open;
      // Antrean temuan yang masih open (sama dengan Queue di popup).
      const turns = turnCounts(
        projectFindings.filter((f) => statusOf(f).key !== "closed"),
      );
      const hasClosed = (env) =>
        periods.some(
          (p) =>
            p.project_id === project.id &&
            p.environment === env &&
            p.status === "Closed",
        );
      const sitOpen = summarizeProject(
        projectFindings.filter((f) => f.environment === "SIT"),
      ).open;
      return {
        project,
        testing,
        sum,
        allSum,
        prodOpen,
        prodSum,
        sit,
        sitOpen,
        hasClosedSit: hasClosed("SIT"),
        hasClosedTesting: hasClosed("Testing"),
        turns,
        archived: project.status === "Archived",
        picName:
          (project.owner_id != null && teamMap.get(project.owner_id)?.name) ||
          "",
      };
    });
  }, [findings, periods, projects, teamMap]);
  const activeSummaries = useMemo(
    () => projectSummaries.filter((row) => !row.archived),
    [projectSummaries],
  );

  const listCounts = useMemo(
    () => ({
      all: activeSummaries.length,
      sit: activeSummaries.filter((r) => r.sit).length,
      testing: activeSummaries.filter((r) => r.testing).length,
      // Setiap proyek otomatis Production (periode lifetime).
      production: activeSummaries.length,
      archived: projectSummaries.length - activeSummaries.length,
    }),
    [projectSummaries, activeSummaries],
  );
  const listPicOptions = useMemo(
    () =>
      [...new Set(activeSummaries.map((r) => r.picName).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b),
      ),
    [activeSummaries],
  );

  const listRows = useMemo(() => {
    const needle = listSearch.trim().toLowerCase();
    const base =
      listSegment === "archived"
        ? projectSummaries.filter((row) => row.archived)
        : activeSummaries;
    const rows = base.filter((row) => {
      if (
        needle &&
        !`${row.project.name} ${row.project.code || ""} ${row.picName}`
          .toLowerCase()
          .includes(needle)
      )
        return false;
      if (listPic === NO_PIC && row.picName) return false;
      if (listPic !== ALL && listPic !== NO_PIC && row.picName !== listPic)
        return false;
      if (listSegment === "sit") return Boolean(row.sit);
      if (listSegment === "testing") return Boolean(row.testing);
      return true;
    });
    const byName = (a, b) => a.project.name.localeCompare(b.project.name);
    return rows.sort((a, b) => {
      if (listSort === "open")
        return b.allSum.open - a.allSum.open || byName(a, b);
      if (listSort === "name") return byName(a, b);
      const sa = a.allSum.score;
      const sb = b.allSum.score;
      if (sa === null && sb === null) return byName(a, b);
      if (sa === null) return 1;
      if (sb === null) return -1;
      if (listSort === "score-high") return sb - sa || byName(a, b);
      return sa - sb || byName(a, b);
    });
  }, [
    projectSummaries,
    activeSummaries,
    listSearch,
    listSegment,
    listSort,
    listPic,
  ]);

  const projectPager = usePagination(
    listRows,
    `${listSearch}|${listSegment}|${listSort}|${listPic}`,
  );
  const findingPager = usePagination(
    visible,
    `${routeProjectId}|${environment}|${search}|${JSON.stringify(applied)}`,
  );

  const listCards = useMemo(() => {
    const running = activeSummaries.filter((r) => r.testing);
    const scored = activeSummaries.filter((r) => r.allSum.score !== null);
    const openAll = activeSummaries.reduce((n, r) => n + r.allSum.open, 0);
    const openProd = activeSummaries.reduce((n, r) => n + r.prodOpen, 0);
    const openTesting = openAll - openProd;
    const lowestRow = scored.reduce(
      (low, r) => (!low || r.allSum.score < low.allSum.score ? r : low),
      null,
    );
    return {
      lowestName: lowestRow?.project.name ?? null,
      running: running.length,
      openTesting,
      openProd,
      open: openAll,
      ready: activeSummaries.reduce((n, r) => n + r.allSum.ready, 0),
      scored: scored.length,
      avg: scored.length
        ? Math.round(
            scored.reduce((n, r) => n + r.allSum.score, 0) / scored.length,
          )
        : null,
      lowest: scored.length
        ? Math.min(...scored.map((r) => r.allSum.score))
        : null,
    };
  }, [activeSummaries]);

  // Hanya user internal: anggota tim proyek + QA controller. Eksternal tidak ikut.
  const assigneesOf = (project) =>
    [
      ...new Set([
        ...(project.member_ids || []),
        ...(project.qa_controller_ids || []),
      ]),
    ]
      .map((id) => teamMap.get(id))
      .filter(Boolean);
  const summaryRow = summaryId
    ? projectSummaries.find((row) => row.project.id === summaryId) || null
    : null;

  const exportProjects = () => {
    const flat = (value) =>
      String(value ?? "")
        .replace(/\s*\n\s*/g, " ")
        .trim();
    const cell = (value) => `"${flat(value).replace(/"/g, '""')}"`;
    const columns = [
      "Project",
      "PIC Lead",
      "Assignee",
      "SIT",
      "UAT",
      "Closed",
      "Total",
      "Open",
      "Score",
      "Prod open",
      "Fatal open",
      "Major open",
      "Waiting on Dev",
      "Waiting on QA",
    ];
    const rows = listRows.map(
      ({ project, sit, testing, allSum, prodOpen, turns }) =>
        [
          project.name,
          picOf(project)?.name ?? "",
          assigneesOf(project)
            .map((person) => person.name)
            .join("; "),
          sit ? `${sit.start_date} – ${sit.end_date || "open"}` : "No SIT",
          testing
            ? `${testing.start_date} – ${testing.end_date || "open"}`
            : "No UAT",
          allSum.closed,
          allSum.total,
          allSum.open,
          allSum.score ?? "",
          prodOpen,
          allSum.byKategori.Fatal || 0,
          allSum.byKategori.Mayor || 0,
          (turns.dev || 0) +
            (turns["dev-working"] || 0) +
            (turns.reopened || 0),
          turns.retest || 0,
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
    const segments = [
      ["all", `All (${listCounts.all})`],
      ["sit", `SIT (${listCounts.sit})`],
      ["testing", `UAT (${listCounts.testing})`],
      ["production", `Production (${listCounts.production})`],
      ["archived", `Archived (${listCounts.archived})`],
    ];
    return (
      <div className="space-y-5" data-testid="qa-project-list">
        <section className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold leading-8 text-slate-900">
              QA &amp; Bug Control
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {{
                score: "Lowest score first",
                "score-high": "Highest score first",
                open: "Most open findings first",
                name: "Sorted by name",
              }[listSort] || ""}{" "}
              • Monitoring project health and UAT cycles.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={exportProjects}
            data-testid="qa-export-projects"
          >
            <DownloadSimple size={16} />
            Export Data
          </Button>
        </section>

        {/* Dashboard */}
        {/* <section
          className="grid grid-cols-2 gap-y-4 lg:grid-cols-4 lg:divide-x lg:divide-slate-200"
          data-testid="qa-kpi-strip"
        >
          <KpiCell
            label="Projects in UAT"
            className="pl-0"
            icon={<Flask size={16} />}
            iconClass="bg-blue-50 text-blue-600"
            value={listCards.running}
            suffix={`/ ${listCounts.all}`}
            hint={
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {listCards.running} Active
              </span>
            }
          />
          <KpiCell
            label="Open Findings"
            icon={<WarningCircle size={16} />}
            iconClass="bg-amber-50 text-amber-600"
            value={listCards.open}
            hint={`${listCards.openTesting} UAT ·${listCards.openProd} Production`}
          />
          <KpiCell
            label="Ready to retest"
            className="pl-0 lg:pl-5"
            icon={<ClockCountdown size={16} />}
            iconClass="bg-blue-50 text-blue-600"
            value={listCards.ready}
            hint="Waiting for QA · Retest queue"
          />
          <KpiCell
            label="Average Quality Score"
            icon={<Gauge size={16} />}
            iconClass="bg-slate-100 text-slate-600"
            value={listCards.avg ?? "—"}
            valueClass={
              listCards.avg === null ? "text-slate-400" : "text-slate-900"
            }
            suffix={listCards.avg === null ? null : "/ 100"}
            aside={
              listCards.avg !== null && <ScoreGauge value={listCards.avg} />
            }
            hint={
              listCards.avg === null ? (
                "No scored projects yet"
              ) : (
                <>
                  Lowest:{" "}
                  <span
                    className={`font-semibold ${nilaiAkhirTone(listCards.lowest)}`}
                  >
                    {listCards.lowest}
                  </span>{" "}
                  ({listCards.lowestName}) · {listCards.scored} scored
                </>
              )
            }
          />
        </section> */}

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-[240px] max-w-full">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <Input
              value={listSearch}
              onChange={(event) => setListSearch(event.target.value)}
              placeholder="Search projects or leads…"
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
                ["score", "Sort: Lowest score"],
                ["score-high", "Sort: Highest score"],
                ["open", "Sort: Most open"],
                ["name", "Sort: Name"],
              ]}
            />
          </div>
          <div className="w-[180px]">
            <Filter
              value={listPic}
              onChange={setListPic}
              options={[
                [ALL, "PIC: All"],
                ...listPicOptions.map((name) => [name, `PIC: ${name}`]),
                [NO_PIC, "PIC: None"],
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
              <table className="w-full min-w-[64rem] text-[13px]">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Project</th>
                    <th className="px-3 py-2.5 font-semibold">SIT</th>
                    <th className="px-3 py-2.5 font-semibold">UAT</th>
                    <th className="px-3 py-2.5 font-semibold">Progress</th>
                    <th className="px-3 py-2.5 font-semibold">Team</th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Score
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
                        No matching projects.
                      </td>
                    </tr>
                  )}
                  {projectPager.pageRows.map(
                    ({
                      project,
                      sit,
                      testing,
                      allSum,
                      hasClosedSit,
                      hasClosedTesting,
                      archived,
                    }) => {
                      const pic = picOf(project);
                      const pct = allSum.total
                        ? Math.round((allSum.closed / allSum.total) * 100)
                        : 0;
                      return (
                        <tr
                          key={project.id}
                          className="cursor-pointer hover:bg-slate-50/70"
                          onClick={() => setSummaryId(project.id)}
                          data-testid={`qa-project-row-${project.id}`}
                        >
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setSummaryId(project.id)}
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
                              <span className="min-w-0">
                                <span className="block truncate text-[13px] font-semibold text-slate-900 hover:text-blue-700">
                                  {project.name}
                                </span>
                                {project.qa_controller_ids?.length ? (
                                  <span className="block text-[11px] text-slate-500">
                                    {project.qa_controller_ids.length} QA
                                  </span>
                                ) : (
                                  <span className="block text-[11px] font-semibold text-red-600">
                                    0 QA · needs a QA
                                  </span>
                                )}
                              </span>
                            </button>
                          </td>
                          {archived ? (
                            <td colSpan={2} className="px-3 py-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                Archived
                              </span>
                            </td>
                          ) : (
                            <>
                              <td className="px-3 py-2">
                                <PeriodStatus
                                  period={sit}
                                  closed={hasClosedSit}
                                  disabled={!project.qa_controller_ids?.length}
                                  onStart={
                                    canTester
                                      ? () => startPeriod(project, "SIT")
                                      : undefined
                                  }
                                />
                              </td>
                              <td className="px-3 py-2">
                                <PeriodStatus
                                  period={testing}
                                  closed={hasClosedTesting}
                                  disabled={!project.qa_controller_ids?.length}
                                  onStart={
                                    canTester
                                      ? () => startPeriod(project, "Testing")
                                      : undefined
                                  }
                                />
                              </td>
                            </>
                          )}
                          <td className="px-3 py-2 ">
                            {allSum.total ? (
                              <div className="w-[120px]">
                                <div className="text-[11px] text-slate-500">
                                  {allSum.total
                                    ? `${allSum.closed} of ${allSum.total} closed`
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
                          <td className="px-3 py-2">
                            {pic ? (
                              <div className="max-w-[160px] truncate text-[13px] text-slate-700">
                                {pic.name}
                              </div>
                            ) : (
                              <div className="text-[11px] font-semibold text-red-600">
                                No PIC
                              </div>
                            )}
                            <div className="mt-1">
                              <PersonStack people={assigneesOf(project)} />
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">
                            {allSum.score !== null ? (
                              <>
                                <div>
                                  <span
                                    className={`text-base font-semibold tabular-nums ${nilaiAkhirTone(allSum.score)}`}
                                  >
                                    {allSum.score}
                                  </span>{" "}
                                  <span className="text-xs text-slate-400">
                                    /100
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  −{allSum.nilai} pts
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="text-base text-slate-300">
                                  —
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  no findings yet
                                </div>
                              </>
                            )}
                          </td>
                          <td
                            className="px-3 py-2 text-right"
                            onClick={(event) => event.stopPropagation()}
                          >
                            {archived ? (
                              <span className="text-xs text-slate-400">
                                Archived
                              </span>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-3 text-xs"
                                onClick={() =>
                                  openProject(
                                    project.id,
                                    testing
                                      ? "Testing"
                                      : sit
                                        ? "SIT"
                                        : undefined,
                                  )
                                }
                                data-testid={`qa-project-uat-${project.id}`}
                              >
                                View findings →
                              </Button>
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
        <ProjectSummaryDialog
          row={summaryRow}
          findings={
            summaryRow
              ? findings.filter((f) => f.project_id === summaryRow.project.id)
              : []
          }
          pic={summaryRow ? picOf(summaryRow.project) : null}
          assignees={summaryRow ? assigneesOf(summaryRow.project) : []}
          onClose={() => setSummaryId(null)}
          onOpenLog={(id) => openProject(id)}
        />
      </div>
    );
  }

  const activePeriods = periods.filter(
    (period) =>
      period.project_id === routeProjectId &&
      period.status === "Active" &&
      (environment === "all"
        ? period.environment !== "Production"
        : period.environment === environment),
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
        requestError?.response?.data?.detail || "Could not save the changes.",
      );
    }
  };

  const askExternalReporter = async (finding, text) => {
    try {
      const result = await askReporter(finding.id, text);
      setFindings((current) =>
        current.map((item) => (item.id === finding.id ? result.finding : item)),
      );
      if (result.telegram_notified)
        toast.success("Message sent. Reporter notified on Telegram.");
      else
        toast.warning("Message saved. Please contact the reporter directly.");
      return true;
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Could not send the question.",
      );
      return false;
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
                    toast.success("Change undone");
                  } catch {
                    toast.error("Undo failed.");
                  }
                },
              },
            }
          : undefined,
      );
      return true;
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Could not save the changes.",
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
      label: `Category: ${QA_KATEGORI_LABEL[applied.kategori] || applied.kategori}`,
      clear: () => setFilter("kategori", ""),
    });
  if (
    applied.retest.length &&
    applied.retest.length < QA_RETEST_STATUSES.length
  )
    chips.push({
      label: `Retest status: ${applied.retest.join(", ")}`,
      clear: () => setFilter("retest", []),
    });
  if (applied.check)
    chips.push({
      label: `Check status: ${applied.check === UNANSWERED ? "No response yet" : applied.check}`,
      clear: () => setFilter("check", ""),
    });

  if (applied.turn)
    chips.push({
      label: `Turn: ${TURN_LABEL[applied.turn]}`,
      clear: () => setFilter("turn", ""),
    });
  if (applied.age)
    chips.push({
      label: `Age: ${AGE_LABEL[applied.age]}`,
      clear: () => setFilter("age", ""),
    });

  if (applied.status)
    chips.push({
      label: `Status: ${STATUS_FILTER_LABEL[applied.status] || applied.status}`,
      clear: () => setFilter("status", ""),
    });

  const exportCsv = () => {
    const columns = [
      "No",
      "Test date",
      "Tester",
      "Menu",
      "Finding log",
      "Tester role",
      "Category",
      "Retest date",
      "Retested by",
      "Retest status",
      "Retest note",
      "Check date",
      "Check status",
      "Check note",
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
    link.download = `findings-log-${currentProject?.code || routeProjectId}.csv`;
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
            Score breakdown · {logName}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-900">
              Findings by category
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[600px] text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <Th className="w-12 text-center">No</Th>
                    <Th className="text-left">Category</Th>
                    <Th className="text-center">OK</Th>
                    <Th className="text-center">NOK</Th>
                    <Th className="text-center">Blm Retest</Th>
                    <Th className="text-center">Confirm / Diluar Lingkup</Th>
                    <Th className="text-center">Total</Th>
                    <Th className="text-center">Points</Th>
                  </tr>
                </thead>
                <tbody>
                  {rekap.map((row) => (
                    <tr
                      key={row.kategori}
                      className="border-t border-slate-100"
                    >
                      <Td className="text-center">{row.no}</Td>
                      <Td>{QA_KATEGORI_LABEL[row.kategori] || row.kategori}</Td>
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
                    <Td>Grand total</Td>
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
              Score calculation
            </h4>
            <div className="max-w-[520px] overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[420px] text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <Th className="w-12 text-center">No</Th>
                    <Th className="text-left">Category</Th>
                    <Th className="text-center">NOK &amp; not retested</Th>
                    <Th className="text-center">Multiplier</Th>
                    <Th className="text-center">Points</Th>
                  </tr>
                </thead>
                <tbody>
                  {rekap.map((row) => (
                    <tr
                      key={row.kategori}
                      className="border-t border-slate-100"
                    >
                      <Td className="text-center">{row.no}</Td>
                      <Td>{QA_KATEGORI_LABEL[row.kategori] || row.kategori}</Td>
                      <Td className="text-center tabular-nums">{row.open}</Td>
                      <Td className="text-center tabular-nums">
                        {row.pengali}
                      </Td>
                      <Td className="text-center tabular-nums">{row.nilai}</Td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <Td />
                    <Td>Total points</Td>
                    <Td />
                    <Td />
                    <Td className="text-center tabular-nums">
                      {rekapTotal.nilai}
                    </Td>
                  </tr>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <Td />
                    <Td>Final score (100 − Total points)</Td>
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
            Close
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
            Module recap
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[520px] text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  <Th className="w-12 text-center">No</Th>
                  <Th className="text-left">Category</Th>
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
                    <Td>{QA_KATEGORI_LABEL[row.kategori] || row.kategori}</Td>
                    <Td className="text-center tabular-nums">{row.ok}</Td>
                    <Td className="text-center tabular-nums">{row.nok}</Td>
                    <Td className="text-center tabular-nums">{row.blm}</Td>
                    <Td className="text-center tabular-nums">{row.conf}</Td>
                    <Td className="text-center tabular-nums">{row.total}</Td>
                  </tr>
                ))}
                <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                  <Td />
                  <Td>Grand total</Td>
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
              <b>{pending.length}</b> findings have no developer response yet:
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
                  Every finding has a developer response.
                </span>
              )}
            </div>
          </div>
        </div>
        <DialogFooter className="border-t border-slate-100 px-4 py-3">
          <Button variant="outline" onClick={() => setModulOpen(false)}>
            Close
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
  const drawerRow = logFindings.find(
    ({ finding }) => finding.id === selectedId,
  );
  // Satu kali baca tanda dibaca per render tabel.
  const seenNow = user?.id ? seenRecord(user.id) : null;

  return (
    <div className="space-y-5" data-testid="qa-page">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate("/quality")}
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-700"
            data-testid="qa-back-to-projects"
          >
            <ArrowLeft size={12} />
            All projects
          </button>
          <h2 className="text-2xl font-semibold leading-8 text-slate-900">
            {logName}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
            {activePeriods.length === 0 && (
              <span>
                {environment === "all" ? "SIT/UAT" : envLabel(environment)}{" "}
                <b className="text-slate-900">no active period</b>
              </span>
            )}
            {activePeriods.map((period) => {
              const days = period.end_date
                ? Math.ceil(
                    (new Date(period.end_date).getTime() - Date.now()) /
                      86400000,
                  )
                : null;
              return (
                <span key={period.id}>
                  {envLabel(period.environment)}{" "}
                  <b className="text-slate-900">
                    {dateOf(period.start_date)} –{" "}
                    {dateOf(period.end_date) || "open"}
                  </b>
                  {days !== null && (
                    <span
                      className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        days < 0
                          ? "bg-red-50 text-red-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {days < 0 ? `${-days} days overdue` : `${days} days left`}
                    </span>
                  )}
                </span>
              );
            })}
            <span>
              PIC{" "}
              <b className="text-slate-900">
                {(currentProject && picOf(currentProject)?.name) || "—"}
              </b>
            </span>
            <span
              className="inline-flex cursor-help items-center gap-1 text-xs text-slate-400"
              title={`Signed in as ${user?.role || "—"}: ${
                canDev && canTester
                  ? qaCanRetest(user?.role)
                    ? "every field is editable"
                    : "every field is editable except retest"
                  : canDev
                    ? "Tester fields are read only"
                    : canTester
                      ? "Developer fields are read only"
                      : "read only"
              }`}
            >
              <Lock size={12} />
              {user?.role || "—"}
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
            Module recap
          </Button>
          {canTester &&
            activePeriods
              .filter((period) => period.environment !== "Production")
              .map((period) => (
                <Button
                  key={period.id}
                  variant="outline"
                  onClick={() => closePeriod(period)}
                >
                  Close {envLabel(period.environment)}
                </Button>
              ))}
          {canTester && (
            <Button
              onClick={() => {
                setSelectedId(null);
                startNewRow();
              }}
              data-testid="qa-add-finding"
            >
              <Plus size={16} weight="bold" />
              Add finding
            </Button>
          )}
        </div>
      </section>

      {/* Strip KPI tanpa kotak, sama dengan daftar proyek /quality. */}
      <section
        className="grid grid-cols-2 gap-y-4 lg:grid-cols-5 lg:divide-x lg:divide-slate-200"
        data-testid="qa-detail-kpi-strip"
      >
        <KpiCell
          label="Findings"
          className="pl-0"
          icon={<ListChecks size={16} />}
          value={visibleFindings.length}
          suffix={`/ ${logFindings.length}`}
          hint="Current filter"
        />
        <KpiCell
          label="Open"
          icon={<WarningCircle size={16} />}
          iconClass="bg-red-50 text-red-600"
          value={openCount}
          valueClass="text-red-700"
          hint={`${kpi.reopened || 0} reopened`}
        />
        <KpiCell
          label="Ready to retest"
          className="pl-0 lg:pl-5"
          icon={<ClockCountdown size={16} />}
          iconClass="bg-amber-50 text-amber-600"
          value={kpi.ready || 0}
          valueClass="text-amber-700"
          hint="Waiting for QA"
        />
        <KpiCell
          label="Closed"
          icon={<CheckCircle size={16} />}
          iconClass="bg-emerald-50 text-emerald-600"
          value={kpi.closed || 0}
          valueClass="text-green-700"
          aside={
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${closedPct}%` }}
              />
            </div>
          }
          hint={`${closedPct}% done`}
        />
        <button
          type="button"
          onClick={() => setRekapOpen(true)}
          data-testid="qa-open-rekap"
          title="Final score = 100 − Σ (NOK + not retested) × multiplier"
          className="col-span-2 rounded-lg text-left transition-colors hover:bg-slate-50 lg:col-span-1 lg:rounded-none"
        >
          <KpiCell
            label="Final Score"
            className="pl-0 lg:pl-5"
            icon={<Gauge size={16} />}
            value={nilaiAkhir}
            valueClass={nilaiAkhirClass}
            suffix="/ 100"
            aside={<ScoreGauge value={nilaiAkhir} />}
            hint={
              <>
                −{rekapTotal.nilai} pts ·{" "}
                <span className="font-medium text-blue-600">View details</span>
              </>
            }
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
                {item === ALL ? "ALL" : envLabel(item)}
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
                [ALL, "Status: All"],
                ["Perlu dikerjakan", STATUS_FILTER_LABEL["Perlu dikerjakan"]],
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
                [ALL, "Category: All"],
                ...QA_KATEGORI.map((item) => [
                  item,
                  QA_KATEGORI_LABEL[item] || item,
                ]),
              ]}
            />
          </div>
          <div className="w-[150px]">
            <Filter
              value={applied.pic || ALL}
              onChange={(value) => setFilter("pic", value === ALL ? "" : value)}
              options={[
                [ALL, "PIC: All"],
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
              placeholder="Search menu or finding log…"
              className="pl-9"
              data-testid="qa-search"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chips.length > 0 && (
            <>
              <span className="text-xs font-medium text-slate-500">
                Active filters:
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
                    aria-label={`Clear filter ${chip.label}`}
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
        </div>

        {error ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
            {error}
          </div>
        ) : loading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
            Loading findings…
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
                    "Finding log",
                    "Category",
                    "Env",
                    "Tester",
                    "Developer",
                    "Last update",
                  ].map((label) => (
                    <Th key={label} className="text-xs">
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
                      No findings for this log and filter.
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
                          {splitLog(finding.description).original}
                        </span>
                        {splitLog(finding.description).messages.length > 0 && (
                          <span className="text-[11px] text-slate-500">
                            {splitLog(finding.description).messages.length}{" "}
                            message(s)
                          </span>
                        )}
                        {user?.id &&
                          selectedId !== finding.id &&
                          hasNewReply(finding, canDev, user.id, seenNow) && (
                            <span
                              className="ml-1.5 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800"
                              data-testid={`qa-new-reply-${finding.id}`}
                            >
                              New reply
                            </span>
                          )}
                      </Td>
                      <Td>
                        <Pill tone={QA_KATEGORI_TONE[finding.kategori]}>
                          {QA_KATEGORI_LABEL[finding.kategori] ||
                            finding.kategori}
                        </Pill>
                      </Td>
                      <Td className="whitespace-nowrap">
                        {envLabel(finding.environment)}
                      </Td>
                      <Td>{finding.reported_by_name || "—"}</Td>
                      <Td>
                        {finding.check_by_name ? (
                          finding.check_by_name
                        ) : status.key !== "closed" ? (
                          <span className="inline-flex whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                            Unassigned
                          </span>
                        ) : (
                          "—"
                        )}
                      </Td>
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
        onAskReporter={askExternalReporter}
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

function PeriodStatus({ period, closed, onStart, disabled }) {
  const days = period?.end_date
    ? Math.ceil((new Date(period.end_date).getTime() - Date.now()) / 86400000)
    : null;
  // Sel ada di dalam baris yang bisa diklik; klik tombol tidak boleh membuka popup.
  const start = (event) => {
    event.stopPropagation();
    onStart();
  };
  const badge = (tone, dot, text) => (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {text}
    </span>
  );

  if (period)
    return (
      <div>
        {badge("bg-emerald-50 text-emerald-700", "bg-emerald-500", "Running")}
        <div className="mt-0.5 text-[11px] tabular-nums text-slate-500">
          {dateOf(period.start_date)} – {dateOf(period.end_date) || "open"}
          {days !== null && days <= 7 && (
            <span
              className={`ml-1 font-semibold ${days < 0 ? "text-red-600" : "text-amber-600"}`}
            >
              · {days < 0 ? `${-days} days overdue` : `${days} days left`}
            </span>
          )}
        </div>
      </div>
    );

  if (closed)
    return (
      <div className="flex flex-col items-start gap-0.5">
        {badge("bg-blue-50 text-blue-700", "bg-blue-500", "Closed")}
        {onStart && (
          <button
            type="button"
            onClick={start}
            disabled={disabled}
            className="text-[11px] font-semibold text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline"
          >
            Start again
          </button>
        )}
      </div>
    );

  if (!onStart)
    return badge("bg-slate-100 text-slate-500", "bg-slate-400", "Not started");

  return (
    <Button
      variant="outline"
      size="sm"
      className="h-7 px-3 text-xs"
      onClick={start}
      disabled={disabled}
    >
      <Plus size={12} weight="bold" />
      Start
    </Button>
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

/**
 * Gauge setengah lingkaran untuk skor 0–100. Warna mengikuti ambang
 * nilaiAkhirTone: ≥90 hijau, ≥75 kuning, selain itu merah.
 */
function ScoreGauge({ value }) {
  const pct = Math.max(0, Math.min(100, value));
  const color = pct >= 90 ? "#10b981" : pct >= 75 ? "#f59e0b" : "#ef4444";
  const arc = "M 6 34 A 26 26 0 0 1 58 34";
  return (
    <svg
      width="64"
      height="38"
      viewBox="0 0 64 38"
      role="img"
      aria-label={`Score ${pct} of 100`}
      className="-mb-1.5"
    >
      <path
        d={arc}
        fill="none"
        stroke="#e2e8f0"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d={arc}
        fill="none"
        stroke={color}
        strokeWidth="7"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray={`${pct} 100`}
      />
    </svg>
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
