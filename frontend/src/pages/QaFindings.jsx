import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  createQaFinding,
  deleteQaAttachment,
  deleteQaFinding,
  fetchQaAttachmentObjectUrl,
  fetchQaAttachments,
  closeQaPeriod,
  createQaPeriod,
  fetchProjects,
  fetchQaPeriods,
  fetchQaFindings,
  updateQaFinding,
  uploadQaAttachments,
} from "@/lib/api";
import {
  QA_CHECK_STATUSES,
  QA_CHECK_TONE,
  QA_DEVELOPER_ROLES,
  QA_ENVIRONMENTS,
  QA_KATEGORI,
  QA_KATEGORI_SEVERITY,
  QA_KATEGORI_TONE,
  QA_RETEST_STATUSES,
  QA_RETEST_TONE,
  QA_TONE,
} from "@/lib/constants";
import {
  buildRekap,
  formatStamp,
  nilaiAkhirOf,
  nilaiAkhirTone,
  sumRekap,
} from "@/lib/qaScore";
import { useAuth } from "@/lib/AuthContext";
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
const emptyFilters = () => ({ pic: "", kategori: "", retest: [], check: "" });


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
  const [attachFor, setAttachFor] = useState(null);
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
        fetchProjects(),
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
  const currentProject = projects.find((project) => project.id === routeProjectId);
  const logName = currentProject?.name || "Log Temuan";
  const picTest = user?.name || "\u2014";
  const roleSebagai = user?.role || "\u2014";
  // The design splits the log in two: testers own the Pengujian columns,
  // developers own the Tindak Lanjut columns. This app's role list has no
  // "Head of IT", so nobody holds both halves at once.
  const canDev = QA_DEVELOPER_ROLES.includes(user?.role);
  const canTester = !canDev;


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
    const env = environment === "all" ? "Testing" : environment;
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
      await createQaFinding({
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
      await load();
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Temuan gagal disimpan.",
      );
    }
  };

  const remove = async (finding) => {
    if (!window.confirm(`Delete ${finding.bug_ref} – ${finding.title}?`)) return;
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
      toast.error(requestError?.response?.data?.detail || "Could not start UAT period.");
    }
  };

  const closePeriod = async (period) => {
    if (!window.confirm(`Close ${period.name}? New findings will no longer be added to this UAT period.`)) return;
    try {
      await closeQaPeriod(period.id);
      toast.success("UAT period closed");
      await load();
    } catch (requestError) {
      toast.error(requestError?.response?.data?.detail || "Could not close UAT period.");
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
                  setPeriodForm({ ...periodForm, start_date: event.target.value })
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
      if (applied.kategori && finding.kategori !== applied.kategori) return false;
      if (applied.retest.length && !applied.retest.includes(finding.retest_status))
        return false;
      if (applied.check === UNANSWERED && finding.check_status) return false;
      if (
        applied.check &&
        applied.check !== UNANSWERED &&
        finding.check_status !== applied.check
      )
        return false;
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
        ({ finding }) => !finding.check_status && finding.retest_status !== "OK",
      ),
    [logFindings],
  );

  if (!routeProjectId) {
    return (
      <div className="space-y-5" data-testid="qa-project-list">
        <section>
          <div className="mb-4">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Project QA state
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Open a project's UAT or Production cell to work its findings
              filtered to that environment.
            </p>
          </div>
          {error ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
              {error}
            </div>
          ) : loading ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
              Loading project QA state…
            </div>
          ) : projectRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
              <div className="font-semibold text-slate-800">
                No projects under QA control
              </div>
              <div className="mt-1 text-sm text-slate-500">
                Archived projects are left out of this list.
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[60rem] text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Project</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold">QA</th>
                      <th className="px-4 py-2.5 font-semibold">UAT</th>
                      <th className="px-4 py-2.5 font-semibold">Production</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Period</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {projectRows.map(({ project, testing, production }) => (
                      <tr
                        key={project.id}
                        className="hover:bg-slate-50/70"
                        data-testid={`qa-project-row-${project.id}`}
                      >
                        <td className="px-4 py-2">
                          <button
                            type="button"
                            onClick={() => openProject(project.id)}
                            className="flex w-full min-w-0 items-center gap-2.5 text-left"
                            data-testid={`qa-project-open-${project.id}`}
                          >
                            <span
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold text-white"
                              style={{ backgroundColor: project.color || "#2563EB" }}
                            >
                              {project.code || project.name.slice(0, 2).toUpperCase()}
                            </span>
                            <span className="truncate font-semibold text-slate-900 hover:text-blue-700">
                              {project.name}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-2">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              PROJECT_STATUS_TONE[project.status] ||
                              "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {project.status || "Active"}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-500">
                          {project.qa_controller_ids?.length || 0}
                        </td>
                        <td className="px-4 py-2">
                          <EnvCell
                            label="UAT"
                            period={testing}
                            detail={
                              testing
                                ? `${testing.start_date} – ${testing.end_date || "open"} · ${testing.open_count} open`
                                : "No active UAT period"
                            }
                            onSelect={() => openProject(project.id, "Testing")}
                            testId={`qa-project-uat-${project.id}`}
                          />
                        </td>
                        <td className="px-4 py-2">
                          <EnvCell
                            label="Production"
                            period={production}
                            detail={
                              production
                                ? `Lifetime · ${production.open_count} open`
                                : "Lifetime period pending migration"
                            }
                            onSelect={() => openProject(project.id, "Production")}
                            testId={`qa-project-prod-${project.id}`}
                          />
                        </td>
                        <td className="px-4 py-2 text-right">
                          {testing ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => closePeriod(testing)}
                            >
                              Close UAT
                            </Button>
                          ) : (
                            <Button size="sm" onClick={() => startPeriod(project)}>
                              Start UAT
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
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


  const setFilter = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setApplied((current) => ({ ...current, [key]: value }));
  };

  const chips = [];
  if (applied.pic)
    chips.push({ label: `PIC: ${applied.pic}`, clear: () => setFilter("pic", "") });
  if (applied.kategori)
    chips.push({
      label: `Kategori: ${applied.kategori}`,
      clear: () => setFilter("kategori", ""),
    });
  if (applied.retest.length && applied.retest.length < QA_RETEST_STATUSES.length)
    chips.push({
      label: `Status Retest: ${applied.retest.join(", ")}`,
      clear: () => setFilter("retest", []),
    });
  if (applied.check)
    chips.push({
      label: `Status Check: ${applied.check}`,
      clear: () => setFilter("check", ""),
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
    const flat = (value) => String(value ?? "").replace(/\s*\n\s*/g, " ").trim();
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
                    <tr key={row.kategori} className="border-t border-slate-100">
                      <Td className="text-center">{row.no}</Td>
                      <Td>{row.kategori}</Td>
                      <Td className="text-center tabular-nums">{row.ok}</Td>
                      <Td className="text-center tabular-nums">{row.nok}</Td>
                      <Td className="text-center tabular-nums">{row.blm}</Td>
                      <Td className="text-center tabular-nums">{row.conf}</Td>
                      <Td className="text-center tabular-nums">{row.total}</Td>
                      <Td className="text-center tabular-nums">{row.totalNilai}</Td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <Td />
                    <Td>Total Keseluruhan</Td>
                    <Td className="text-center tabular-nums">{rekapTotal.ok}</Td>
                    <Td className="text-center tabular-nums">{rekapTotal.nok}</Td>
                    <Td className="text-center tabular-nums">{rekapTotal.blm}</Td>
                    <Td className="text-center tabular-nums">{rekapTotal.conf}</Td>
                    <Td className="text-center tabular-nums">{rekapTotal.total}</Td>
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
                    <tr key={row.kategori} className="border-t border-slate-100">
                      <Td className="text-center">{row.no}</Td>
                      <Td>{row.kategori}</Td>
                      <Td className="text-center tabular-nums">{row.open}</Td>
                      <Td className="text-center tabular-nums">{row.pengali}</Td>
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
                    <Td className={`text-center tabular-nums ${nilaiAkhirClass}`}>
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
                  <Td className="text-center tabular-nums">{rekapTotal.conf}</Td>
                  <Td className="text-center tabular-nums">{rekapTotal.total}</Td>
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
                    setHighlightId(row.finding.id);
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

  return (
    <div className="space-y-5" data-testid="qa-page">
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-semibold leading-8 text-slate-900">
            Manajemen Temuan
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Log temuan UAT per modul — hasil pengujian tester dan tindak lanjut
            developer
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex gap-1 rounded-xl bg-slate-200 p-1">
            <button
              type="button"
              onClick={() => setTab("general")}
              data-testid="qa-tab-general"
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
                tab === "general"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600"
              }`}
            >
              General
              <span className="rounded-full bg-red-500 px-1.5 py-px text-[11px] font-bold text-white">
                {logFindings.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("info")}
              data-testid="qa-tab-info"
              className={`rounded-lg px-4 py-2 text-xs font-semibold ${
                tab === "info" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"
              }`}
            >
              Info-Tab
            </button>
          </div>
          <Button variant="outline" onClick={() => navigate("/quality")}>
            Back to projects
          </Button>
        </div>
      </section>

      <section className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-0 max-w-[460px] flex-[1_1_320px]">
          <Label className="mb-1 block text-xs font-medium text-gray-500">
            Nama Log Temuan
          </Label>
          <Filter
            value={String(routeProjectId)}
            onChange={(value) => openProject(value, routeEnvironment || undefined)}
            options={projects
              .filter((project) => project.status !== "Archived")
              .map((project) => [
                String(project.id),
                `${project.name}  (${
                  findings.filter((finding) => finding.project_id === project.id)
                    .length
                } temuan)`,
              ])}
          />
        </div>
        <div className="grid flex-[999_1_480px] grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
          <ScoreTile label="Total Temuan" value={logFindings.length} />
          <ScoreTile
            label="Total Nilai Log"
            value={rekapTotal.nilai}
            valueClass="text-amber-700"
          />
          <ScoreTile
            label="Nilai Akhir"
            value={nilaiAkhir}
            valueClass={nilaiAkhirClass}
            hint={`(100 − ${rekapTotal.nilai}) = ${nilaiAkhir}`}
          />
          <div className="flex flex-col justify-between gap-1.5 rounded-xl border border-slate-200 px-3.5 py-3">
            <div className="text-xs font-medium text-slate-500">
              Rekap Penilaian
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRekapOpen(true)}
              data-testid="qa-open-rekap"
            >
              Lihat Detail
            </Button>
          </div>
        </div>
      </section>

      {tab === "info" ? (
        <section
          className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4 rounded-xl border border-slate-200 bg-white p-5 text-sm"
          data-testid="qa-info-tab"
        >
          <div>
            <div className="text-xs font-medium text-gray-500">Aplikasi</div>
            <div className="mt-0.5 font-semibold text-slate-900">{logName}</div>
          </div>
          <div>
            <div className="text-xs font-medium text-gray-500">Tahap</div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {environment === "all" ? "UAT" : environment}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-gray-500">
              Periode Pengujian
            </div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {activePeriod
                ? `${activePeriod.start_date} – ${activePeriod.end_date || "open"}`
                : "Belum ada periode aktif"}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-gray-500">Aturan Nilai</div>
            <div className="mt-0.5 text-slate-700">
              Nilai Akhir = 100 − Σ (NOK + Blm Retest) × Pengali
            </div>
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 text-[13px] text-blue-900">
            <Lock size={16} className="text-blue-600" />
            <span>
              <b>Akses {user?.role || "—"}:</b>{" "}
              {canDev
                ? "hanya bisa menanggapi bagian Developer (Status Check & Keterangan Check). Bagian Tester hanya bisa dibaca."
                : "bisa menambah temuan dan mengubah Status Retest. Bagian Developer hanya bisa dibaca."}
            </span>
            <span className="ml-auto flex flex-wrap gap-1.5">
              <AccessPill on={canTester}>Tambah temuan</AccessPill>
              <AccessPill on={canTester}>Bagian Tester</AccessPill>
              <AccessPill on={canDev}>Bagian Developer</AccessPill>
            </span>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div className="max-w-[230px] flex-[1_1_170px]">
              <Label className="mb-1 block text-xs font-medium text-gray-500">
                PIC Test
              </Label>
              <Filter
                value={draft.pic || ALL}
                onChange={(value) =>
                  setDraft({ ...draft, pic: value === ALL ? "" : value })
                }
                options={[
                  [ALL, "Semua PIC"],
                  ...picOptions.map((name) => [name, name]),
                ]}
              />
            </div>
            <div className="max-w-[230px] flex-[1_1_170px]">
              <Label className="mb-1 block text-xs font-medium text-gray-500">
                Kategori
              </Label>
              <Filter
                value={draft.kategori || ALL}
                onChange={(value) =>
                  setDraft({ ...draft, kategori: value === ALL ? "" : value })
                }
                options={[
                  [ALL, "Semua Kategori"],
                  ...QA_KATEGORI.map((item) => [item, item]),
                ]}
              />
            </div>
            <div className="max-w-[230px] flex-[1_1_170px]">
              <Label className="mb-1 block text-xs font-medium text-gray-500">
                Status Retest
              </Label>
              <RetestMultiSelect
                values={draft.retest}
                onChange={(values) => setDraft({ ...draft, retest: values })}
              />
            </div>
            <div className="max-w-[230px] flex-[1_1_170px]">
              <Label className="mb-1 block text-xs font-medium text-gray-500">
                Status Check
              </Label>
              <Filter
                value={draft.check || ALL}
                onChange={(value) =>
                  setDraft({ ...draft, check: value === ALL ? "" : value })
                }
                options={[
                  [ALL, "Semua Status Check"],
                  ...QA_CHECK_STATUSES.map((item) => [item, item]),
                  [UNANSWERED, UNANSWERED],
                ]}
              />
            </div>
            <Button onClick={() => setApplied({ ...draft })} data-testid="qa-apply-filters">
              <Funnel size={15} />
              Submit
            </Button>
            <div className="flex-1" />
            <div className="relative min-w-0 flex-[1_1_200px] max-w-[260px]">
              <MagnifyingGlass
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari menu atau log temuan"
                className="pl-9"
                data-testid="qa-search"
              />
            </div>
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
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg bg-slate-100 p-1">
              {[ALL, ...QA_ENVIRONMENTS].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setEnvironment(item === ALL ? "all" : item)}
                  className={`whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                    (environment === "all" ? ALL : environment) === item
                      ? "bg-white text-blue-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {item === ALL ? "All environments" : item}
                </button>
              ))}
            </div>
            <div className="flex-1" />
            {canTester && (
              <Button
                onClick={startNewRow}
                disabled={Boolean(newRow)}
                data-testid="qa-add-finding"
              >
                <Plus size={16} weight="bold" />
                Tambah Temuan
              </Button>
            )}
          </div>

          {chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">
                Filter Aktif:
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
                Reset Filter
              </button>
            </div>
          )}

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
                className="min-w-[2230px] border-collapse text-[13px]"
                data-testid="qa-log-table"
              >
                <colgroup>
                  {[
                    44, 36, 100, 140, 150, 260, 120, 110, 100, 130, 150, 180, 100,
                    150, 220, 160, 80,
                  ].map((width, index) => (
                    <col key={index} style={{ width: `${width}px` }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th
                      colSpan={12}
                      className="bg-slate-100 px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-slate-600"
                    >
                      Pengujian · Tester{" "}
                      <span className="font-medium normal-case tracking-normal text-slate-500">
                        — {canTester ? "bisa diubah" : "hanya baca"}
                      </span>
                    </th>
                    <th
                      colSpan={5}
                      className="border-l border-blue-200 bg-blue-50 px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-blue-700"
                    >
                      Tindak Lanjut · Developer{" "}
                      <span className="font-medium normal-case tracking-normal text-blue-900/70">
                        — {canDev ? "bisa diubah" : "hanya baca"}
                      </span>
                    </th>
                  </tr>
                  <tr className="bg-slate-50 text-slate-500">
                    <Th className="text-center">No</Th>
                    <Th className="text-center" aria-label="Lampiran">
                      <Paperclip size={14} />
                    </Th>
                    <Th>Tgl Test</Th>
                    <Th>PIC Test</Th>
                    <Th>Menu</Th>
                    <Th>Log Temuan</Th>
                    <Th>Role Sebagai</Th>
                    <Th>Kategori</Th>
                    <Th>Tgl Retest</Th>
                    <Th>PIC Retest</Th>
                    <Th>Status Retest</Th>
                    <Th>Keterangan Retest</Th>
                    <Th className="border-l border-blue-200 bg-blue-50/60">
                      Tgl Check
                    </Th>
                    <Th className="bg-blue-50/60">Status Check</Th>
                    <Th className="bg-blue-50/60">Keterangan Check</Th>
                    <Th className="bg-blue-50/60">Developer</Th>
                    <Th className="text-right">Aksi</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 && !newRow && (
                    <tr>
                      <td
                        colSpan={17}
                        className="px-4 py-12 text-sm text-slate-500"
                      >
                        Belum ada temuan untuk log dan filter ini.
                      </td>
                    </tr>
                  )}
                  {visible.map((row) => {
                    const { finding, no } = row;
                    return (
                      <tr
                        key={finding.id}
                        data-testid={`qa-row-${no}`}
                        className={
                          highlightId === finding.id
                            ? "bg-amber-50 shadow-[inset_3px_0_0_#f59e0b]"
                            : finding.retest_status === "NOK"
                              ? "bg-red-50/40"
                              : ""
                        }
                      >
                        <Td className="text-center font-semibold text-slate-900">
                          {no}
                        </Td>
                        <Td className="text-center">
                          <button
                            type="button"
                            onClick={() => setAttachFor(finding)}
                            aria-label={`Lampiran baris ${no}`}
                            data-testid={`qa-lampiran-${no}`}
                            className="relative inline-flex items-center rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
                          >
                            <Paperclip size={15} />
                            {finding.attachment_count > 0 && (
                              <span className="ml-0.5 text-[10px] font-bold text-blue-700">
                                {finding.attachment_count}
                              </span>
                            )}
                          </button>
                        </Td>
                        <Td className="whitespace-pre-line tabular-nums">
                          {formatStamp(finding.found_at)}
                        </Td>
                        <Td>{finding.reported_by_name || "—"}</Td>
                        <Td>
                          {canTester ? (
                            <InlineText
                              value={finding.title}
                              multiline={false}
                              placeholder="mis. Purchase Order - Form Edit"
                              ariaLabel={`Menu baris ${no}`}
                              testId={`qa-menu-${no}`}
                              onSave={(text) =>
                                patchFinding(
                                  finding,
                                  { title: text },
                                  `Menu baris ${no} disimpan`,
                                )
                              }
                            />
                          ) : (
                            finding.title
                          )}
                        </Td>
                        <Td className="text-slate-900">
                          {canTester ? (
                            <InlineText
                              value={finding.description}
                              placeholder="Jelaskan langkah, hasil yang muncul dan hasil yang diharapkan"
                              ariaLabel={`Log Temuan baris ${no}`}
                              testId={`qa-log-${no}`}
                              onSave={(text) =>
                                patchFinding(
                                  finding,
                                  { description: text },
                                  `Log Temuan baris ${no} disimpan`,
                                )
                              }
                            />
                          ) : (
                            <span className="whitespace-pre-line">
                              {finding.description}
                            </span>
                          )}
                        </Td>
                        <Td className="text-slate-500">
                          {finding.reported_by_role || "—"}
                        </Td>
                        <Td>
                          {canTester ? (
                            <StatusSelect
                              value={finding.kategori}
                              tone={QA_KATEGORI_TONE[finding.kategori]}
                              options={QA_KATEGORI}
                              onChange={(value) =>
                                patchFinding(
                                  finding,
                                  {
                                    kategori: value,
                                    severity: QA_KATEGORI_SEVERITY[value],
                                  },
                                  `Kategori baris ${no} → ${value}`,
                                )
                              }
                              testId={`qa-kategori-${no}`}
                            />
                          ) : (
                            <Pill tone={QA_KATEGORI_TONE[finding.kategori]}>
                              {finding.kategori}
                            </Pill>
                          )}
                        </Td>
                        <Td className="whitespace-pre-line tabular-nums">
                          {formatStamp(finding.retest_at)}
                        </Td>
                        <Td>{finding.retest_by_name || "—"}</Td>
                        <Td>
                          {canTester ? (
                            <StatusSelect
                              value={finding.retest_status}
                              tone={QA_RETEST_TONE[finding.retest_status]}
                              options={QA_RETEST_STATUSES}
                              onChange={(value) =>
                                patchFinding(
                                  finding,
                                  { retest_status: value },
                                  `Status Retest temuan ${no} → ${value}`,
                                )
                              }
                              testId={`qa-retest-${no}`}
                            />
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              <Pill tone={QA_RETEST_TONE[finding.retest_status]}>
                                {finding.retest_status}
                              </Pill>
                              <Lock size={11} className="text-slate-400" />
                            </span>
                          )}
                        </Td>
                        <Td className="whitespace-pre-line">
                          {finding.retest_note}
                        </Td>
                        <Td className="whitespace-pre-line border-l border-blue-100 tabular-nums">
                          {formatStamp(finding.check_at)}
                        </Td>
                        <Td>
                          {canDev ? (
                            <StatusSelect
                              value={finding.check_status || ""}
                              tone={
                                finding.check_status
                                  ? QA_CHECK_TONE[finding.check_status]
                                  : "outline"
                              }
                              options={QA_CHECK_STATUSES}
                              placeholder="+ Tanggapi"
                              onChange={(value) =>
                                patchFinding(
                                  finding,
                                  { check_status: value },
                                  `Status Check temuan ${no} → ${value}`,
                                )
                              }
                              testId={`qa-check-${no}`}
                            />
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              {finding.check_status ? (
                                <Pill tone={QA_CHECK_TONE[finding.check_status]}>
                                  {finding.check_status}
                                </Pill>
                              ) : (
                                <span className="text-xs text-slate-500">
                                  Menunggu developer
                                </span>
                              )}
                              <Lock size={11} className="text-slate-400" />
                            </span>
                          )}
                        </Td>
                        <Td>
                          {canDev ? (
                            <InlineText
                              value={finding.check_note}
                              placeholder="Tambah keterangan…"
                              ariaLabel={`Keterangan Check baris ${no}`}
                              testId={`qa-note-${no}`}
                              onSave={(text) =>
                                patchFinding(
                                  finding,
                                  { check_note: text },
                                  `Keterangan Check baris ${no} disimpan`,
                                )
                              }
                            />
                          ) : (
                            <span className="whitespace-pre-line">
                              {finding.check_note}
                            </span>
                          )}
                        </Td>
                        <Td>{finding.check_by_name || "—"}</Td>
                        <Td className="text-right">
                          {canTester && (
                            <button
                              type="button"
                              onClick={() => remove(finding)}
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label={`Hapus temuan ${no}`}
                            >
                              <Trash size={14} />
                            </button>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                  {newRow && (
                    <>
                      <tr className="bg-blue-50/50" data-testid="qa-draft-row">
                        <Td className="text-center font-semibold text-slate-900">
                          {logFindings.length + 1}
                        </Td>
                        <Td className="text-center">
                          <span
                            title="Simpan temuan dulu sebelum menambah lampiran"
                            className="inline-flex p-1 text-slate-300"
                          >
                            <Paperclip size={15} />
                          </span>
                        </Td>
                        <Td className="text-slate-400">—</Td>
                        <Td>{picTest}</Td>
                        <Td>
                          <InlineText
                            value={newRow.title}
                            multiline={false}
                            autoFocus
                            placeholder="mis. Purchase Order - Form Edit"
                            ariaLabel="Menu temuan baru"
                            testId="qa-draft-menu"
                            live
                            onSave={(text) =>
                              setNewRow((current) => ({ ...current, title: text }))
                            }
                          />
                        </Td>
                        <Td>
                          <InlineText
                            value={newRow.description}
                            placeholder="Jelaskan langkah, hasil yang muncul dan hasil yang diharapkan"
                            ariaLabel="Log temuan baru"
                            testId="qa-draft-log"
                            live
                            onSave={(text) =>
                              setNewRow((current) => ({
                                ...current,
                                description: text,
                              }))
                            }
                          />
                        </Td>
                        <Td className="text-slate-500">{roleSebagai}</Td>
                        <Td>
                          <StatusSelect
                            value={newRow.kategori}
                            tone={QA_KATEGORI_TONE[newRow.kategori]}
                            options={QA_KATEGORI}
                            onChange={(value) =>
                              setNewRow((current) => ({
                                ...current,
                                kategori: value,
                              }))
                            }
                            testId="qa-draft-kategori"
                          />
                        </Td>
                        <Td className="text-slate-400">—</Td>
                        <Td className="text-slate-400">—</Td>
                        <Td>
                          <Pill tone={QA_RETEST_TONE["Blm Retest"]}>
                            Blm Retest
                          </Pill>
                        </Td>
                        <Td />
                        <Td className="border-l border-blue-100 text-slate-400">
                          —
                        </Td>
                        <Td className="text-xs text-slate-500">
                          Menunggu developer
                        </Td>
                        <Td />
                        <Td className="text-slate-400">—</Td>
                        <Td className="text-right">
                          <div className="flex justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={saveNewRow}
                              aria-label="Simpan temuan baru"
                              data-testid="qa-draft-save"
                              className="rounded p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                            >
                              <Check size={15} weight="bold" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setNewRow(null);
                                setNewRowError(false);
                              }}
                              aria-label="Batalkan temuan baru"
                              data-testid="qa-draft-cancel"
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              <X size={15} weight="bold" />
                            </button>
                          </div>
                        </Td>
                      </tr>
                      {newRowError && (
                        <tr className="bg-blue-50/50">
                          <Td />
                          <Td />
                          <Td />
                          <Td />
                          <Td colSpan={13} className="text-xs text-red-600">
                            Menu dan Log Temuan wajib diisi.
                          </Td>
                        </tr>
                      )}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-xs text-slate-500">
            Bagian yang terkunci hanya bisa dibaca oleh role ini. Tanggal dan nama
            PIC / Developer terisi otomatis dari user yang login.
          </p>
        </div>
      )}

      {attachFor && (
        <LampiranDialog
          finding={attachFor}
          no={
            logFindings.find(({ finding }) => finding.id === attachFor.id)?.no ??
            0
          }
          canEdit={canTester}
          actorId={user?.id}
          onClose={() => setAttachFor(null)}
          onChanged={load}
        />
      )}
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
          <SelectItem key={optionValue} value={optionValue}>{label}</SelectItem>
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
      <div className={`text-2xl font-semibold leading-8 tabular-nums ${valueClass}`}>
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
        on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"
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
    <textarea rows={rows} {...shared} className={`${shared.className} resize-y`} />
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
      setProblem(requestError?.response?.data?.detail || "Hapus lampiran gagal.");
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
              {busy ? "Mengunggah…" : "Lampirkan screenshot / rekaman (PNG, JPEG, GIF, WEBP, PDF — maks 10 MB)"}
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


function EnvCell({ label, period, detail, onSelect, testId }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      data-testid={testId}
      aria-label={`Open ${label} findings`}
      className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-blue-50"
    >
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
          period ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            period ? "bg-emerald-500" : "bg-slate-400"
          }`}
        />
        {period ? "Active" : "Not active"}
      </span>
      <span className="truncate text-xs text-slate-500">{detail}</span>
    </button>
  );
}
