import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  CaretLeft,
  CaretRight,
  CheckCircle,
  ClockCountdown,
  ListChecks,
  MagnifyingGlass,
  Plus,
  SignOut,
  TelegramLogo,
  WarningCircle,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import KpiCell from "@/components/KpiCell";
import NexoraLogo from "@/components/NexoraLogo";
import NotificationBell, {
  useNotifications,
} from "@/components/external/NotificationBell";
import TablePager, { usePagination } from "@/components/TablePager";
import PortalMobile from "@/components/external/PortalMobile";
import PortalFindingDrawer from "@/components/external/PortalFindingDrawer";
import PortalReportDrawer from "@/components/external/PortalReportDrawer";
import ReporterChat from "@/components/external/ReporterChat";
import StatusBadge, {
  formatDate,
  KategoriText,
  STATUSES,
} from "@/components/external/StatusBadge";
import { envLabel, TELEGRAM_BOT_URL } from "@/lib/constants";
import useIsMobile from "@/lib/useIsMobile";
import {
  clearExternalToken,
  fetchExternalFindings,
  fetchExternalMe,
  fetchExternalProjects,
  getExternalToken,
} from "@/lib/externalApi";

const ALL = "all";
const ENVIRONMENTS = ["Testing", "Production"];
// Gabungan status yang masih dikerjakan tim.
const IN_PROGRESS = "in-progress";
const IN_PROGRESS_STATUSES = ["Open", "Reopened", "In fix"];

const matchesStatus = (finding, status) =>
  status === ALL ||
  (status === IN_PROGRESS
    ? IN_PROGRESS_STATUSES.includes(finding.status)
    : finding.status === status);

// Yang perlu aksi pelapor di atas, yang sudah selesai di bawah.
const STATUS_RANK = { "Ready to retest": 0, Closed: 2 };
const rankOf = (finding) => STATUS_RANK[finding.status] ?? 1;

const initialsOf = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

export default function ExternalPortal() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [projects, setProjects] = useState([]);
  const [findings, setFindings] = useState([]);
  const [segment, setSegment] = useState("mine");
  const [search, setSearch] = useState("");
  // Proyek dan tab disimpan di alamat, supaya tidak hilang saat halaman dimuat ulang.
  const [params, setParams] = useSearchParams();
  const selectedId = Number(params.get("project")) || null;
  const environment = ENVIRONMENTS.includes(params.get("env"))
    ? params.get("env")
    : ALL;
  const setEnvironment = (env) => {
    const next = new URLSearchParams(params);
    if (env === ALL) next.delete("env");
    else next.set("env", env);
    setParams(next, { replace: true });
  };
  const [status, setStatus] = useState(ALL);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const signedIn = !!getExternalToken();
  const isMobile = useIsMobile();

  const load = useCallback(async () => {
    try {
      const [user, projectList, findingList] = await Promise.all([
        fetchExternalMe(),
        fetchExternalProjects(),
        fetchExternalFindings(),
      ]);
      setMe(user);
      setProjects(projectList);
      setFindings(findingList);
      setError("");
    } catch {
      setError("Could not load your data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  // Perbarui daftar berkala dan saat tab dibuka lagi, supaya notifikasi muncul.
  useEffect(() => {
    if (!signedIn) return undefined;
    // Proyek ikut dimuat ulang supaya proyek yang baru ditambahkan admin muncul.
    const refresh = () =>
      Promise.all([fetchExternalFindings(), fetchExternalProjects()])
        .then(([findingList, projectList]) => {
          setFindings(findingList);
          setProjects(projectList);
        })
        .catch(() => {});
    // Tiap 20 detik selama tab terlihat, supaya pesan chat cepat masuk.
    const tick = () => document.visibilityState === "visible" && refresh();
    const timer = setInterval(tick, 20000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [signedIn]);

  // Kalau hanya punya satu proyek, langsung masuk ke proyek itu.
  const project =
    projects.length === 1
      ? projects[0]
      : projects.find((p) => p.id === selectedId);
  // Lonceng tetap untuk semua proyek; daftar dan angka hanya proyek terpilih.
  const allMine = useMemo(() => findings.filter((f) => f.is_mine), [findings]);
  const notifications = useNotifications(me?.id, allMine, openId);
  const projectFindings = useMemo(
    () => findings.filter((f) => f.project_id === project?.id),
    [findings, project?.id],
  );
  const scoped = useMemo(
    () =>
      projectFindings.filter(
        (f) => environment === ALL || f.environment === environment,
      ),
    [projectFindings, environment],
  );
  const mine = useMemo(() => scoped.filter((f) => f.is_mine), [scoped]);
  const countMine = (value) =>
    mine.filter((f) => matchesStatus(f, value)).length;

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (segment === "mine" ? mine : scoped)
      .filter(
        (f) =>
          (!query ||
            `${f.title} ${f.bug_ref || ""}`.toLowerCase().includes(query)) &&
          matchesStatus(f, status),
      )
      // Sort stabil: urutan server (terbaru di atas) tetap di dalam tiap kelompok.
      .sort((a, b) => rankOf(a) - rankOf(b));
  }, [scoped, mine, segment, search, status]);

  const pager = usePagination(
    rows,
    [project?.id, segment, search, environment, status].join("|"),
  );

  if (!signedIn) return <Navigate to="/login" replace />;

  const signOut = () => {
    clearExternalToken();
    navigate("/login", { replace: true });
  };

  const retry = () => {
    setLoading(true);
    load();
  };

  const clearFilters = () => {
    setSearch("");
    setStatus(ALL);
  };

  const openProject = (id) => {
    clearFilters();
    setSegment("mine");
    setParams(id ? { project: String(id) } : {});
  };

  // Filter lain dikosongkan supaya jumlah baris sama dengan angka di KPI.
  const kpiFilter = (value) => {
    const active =
      segment === "mine" &&
      status === value &&
      !search.trim();
    return {
      active: active && value !== ALL,
      onClick: () => {
        clearFilters();
        setSegment("mine");
        setStatus(active ? ALL : value);
      },
    };
  };

  // Lingkungan dipilih pelapor di form; tab yang dibuka tidak menentukannya.
  const canReport = !!(project?.uat_active || project?.production_active);

  const drawers = (
    <>
      {/* Chat disembunyikan selama drawer terbuka supaya tidak bertumpuk. */}
      <ReporterChat
        me={me}
        findings={allMine}
        onSaved={load}
        onOpen={setOpenId}
        mobile={isMobile}
        open={chatOpen}
        onOpenChange={setChatOpen}
        onUnreadChange={setChatUnread}
        hidden={reporting || !!openId}
      />
      {reporting && project && (
        <PortalReportDrawer
          project={project}
          findings={findings}
          onClose={() => setReporting(false)}
          onCreated={(finding) => {
            setReporting(false);
            // Buka proyek laporan itu supaya langsung terlihat.
            openProject(finding.project_id);
            load();
          }}
        />
      )}
      {openId && (
        <PortalFindingDrawer
          findingId={openId}
          summary={findings.find((f) => f.id === openId)}
          projects={projects}
          onSaved={load}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );

  if (isMobile) {
    const showStatus = (value) => {
      clearFilters();
      setSegment("mine");
      setStatus(value);
    };
    return (
      <>
        <PortalMobile
          me={me}
          projects={projects}
          findings={findings}
          project={project}
          loading={loading}
          error={error}
          onRetry={retry}
          allValue={ALL}
          environments={[ALL, ...ENVIRONMENTS]}
          environment={environment}
          onEnvironment={setEnvironment}
          projectFindings={projectFindings}
          mineCount={mine.length}
          scopedCount={scoped.length}
          kpis={[
            {
              label: "My reports",
              value: ALL,
              count: mine.length,
              icon: <ListChecks size={16} />,
              iconClass: "bg-slate-100 text-slate-600",
            },
            {
              label: "In progress",
              value: IN_PROGRESS,
              count: countMine(IN_PROGRESS),
              icon: <WarningCircle size={16} />,
              iconClass: "bg-amber-50 text-amber-600",
            },
            {
              label: "Ready to retest",
              value: "Ready to retest",
              count: countMine("Ready to retest"),
              icon: <ClockCountdown size={16} />,
              iconClass: "bg-blue-50 text-blue-600",
            },
            {
              label: "Closed",
              value: "Closed",
              count: countMine("Closed"),
              icon: <CheckCircle size={16} />,
              iconClass: "bg-emerald-50 text-emerald-600",
            },
          ]}
          onKpi={showStatus}
          onPickProject={openProject}
          segment={segment}
          onSegment={setSegment}
          search={search}
          onSearch={setSearch}
          status={status}
          onStatus={setStatus}
          statusOptions={[
            [ALL, "All"],
            [IN_PROGRESS, "In progress"],
            ...STATUSES.map((s) => [s, s]),
          ]}
          rows={rows}
          resetKey={[project?.id, segment, search, environment, status].join(
            "|",
          )}
          onClear={clearFilters}
          onOpen={setOpenId}
          onReport={() => setReporting(true)}
          canReport={canReport}
          notifications={notifications}
          chatUnread={chatUnread}
          onChat={() => setChatOpen(true)}
          onSignOut={signOut}
        />
        {drawers}
      </>
    );
  }

  const reportButton = (
    <Button
      className="bg-blue-600 hover:bg-blue-700"
      onClick={() => setReporting(true)}
      disabled={!canReport}
      title={
        canReport ? undefined : "No active UAT or Production period yet"
      }
      data-testid="portal-report"
    >
      <Plus size={16} className="mr-1.5" />
      Add finding
    </Button>
  );

  const sourceCount = segment === "mine" ? mine.length : scoped.length;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <NexoraLogo compact />
            <span className="hidden font-semibold text-slate-900 sm:block">
              Report Portal
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <NotificationBell
              items={notifications.items}
              onOpen={setOpenId}
              onMarkAllRead={notifications.markAllRead}
            />
            <Button variant="ghost" size="sm" asChild>
              <a
                href={TELEGRAM_BOT_URL}
                target="_blank"
                rel="noreferrer"
                aria-label="Telegram bot"
              >
                <TelegramLogo size={18} className="text-sky-600" />
                <span className="ml-1.5 hidden sm:inline">Telegram bot</span>
              </a>
            </Button>
            {me && (
              <div className="flex min-w-0 items-center gap-2 px-1">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                  {initialsOf(me.name)}
                </span>
                <span className="hidden max-w-[180px] truncate text-sm text-slate-700 sm:block">
                  {me.name}
                </span>
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={signOut}
              aria-label="Sign out"
            >
              <SignOut size={18} />
              <span className="ml-1.5 hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {project && projects.length > 1 && (
              <button
                type="button"
                onClick={() => openProject(null)}
                className="mb-1 flex items-center gap-1 text-sm text-blue-700"
                data-testid="portal-all-projects"
              >
                <CaretLeft size={14} /> All projects
              </button>
            )}
            <h1 className="break-words text-2xl font-semibold text-slate-900">
              {project
                ? project.name
                : me?.name
                  ? `Hi, ${me.name}`
                  : "Reporter Portal"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {project
                ? "Track the issues you reported and their progress."
                : "Choose a project to see its findings and report a problem."}
            </p>
          </div>
          {!loading && !error && project && reportButton}
        </div>

        {loading ? (
          <Message>Loading…</Message>
        ) : error ? (
          <Message
            title={error}
            action={
              <Button variant="outline" onClick={retry}>
                Try again
              </Button>
            }
          >
            Check your connection, then try again.
          </Message>
        ) : projects.length === 0 ? (
          <Message title="No project yet">
            An admin will assign you to a project. You can report findings after
            that.
          </Message>
        ) : !project ? (
          <ProjectPicker
            projects={projects}
            findings={findings}
            onPick={openProject}
          />
        ) : (
          <>
            <div
              className="flex w-full rounded-lg bg-slate-100 p-1 sm:w-fit"
              data-testid="portal-env-tabs"
            >
              {[ALL, ...ENVIRONMENTS].map((env) => (
                <button
                  key={env}
                  type="button"
                  aria-pressed={environment === env}
                  onClick={() => setEnvironment(env)}
                  className={`flex-1 whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                    environment === env
                      ? "bg-white text-blue-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {env === ALL ? "All" : envLabel(env)} (
                  {
                    projectFindings.filter(
                      (f) => env === ALL || f.environment === env,
                    ).length
                  }
                  )
                </button>
              ))}
            </div>

            <section
              className="grid grid-cols-2 gap-y-4 lg:grid-cols-4 lg:divide-x lg:divide-slate-200"
              data-testid="portal-kpi-strip"
            >
              <KpiCell
                label="My reports"
                className="pl-0"
                icon={<ListChecks size={16} />}
                iconClass="bg-slate-100 text-slate-600"
                value={mine.length}
                {...kpiFilter(ALL)}
              />
              <KpiCell
                label="In progress"
                icon={<WarningCircle size={16} />}
                iconClass="bg-amber-50 text-amber-600"
                value={countMine(IN_PROGRESS)}
                {...kpiFilter(IN_PROGRESS)}
              />
              <KpiCell
                label="Ready to retest"
                className="pl-0 lg:pl-5"
                icon={<ClockCountdown size={16} />}
                iconClass="bg-blue-50 text-blue-600"
                value={countMine("Ready to retest")}
                {...kpiFilter("Ready to retest")}
              />
              <KpiCell
                label="Closed"
                icon={<CheckCircle size={16} />}
                iconClass="bg-emerald-50 text-emerald-600"
                value={countMine("Closed")}
                {...kpiFilter("Closed")}
              />
            </section>

            <div className="flex flex-wrap items-center gap-2">
              {/* <div className="flex w-full rounded-lg bg-slate-100 p-1 sm:w-auto">
                {[
                  ["mine", "My reports", mine.length],
                  ["all", "All findings", scoped.length],
                ].map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={segment === key}
                    onClick={() => setSegment(key)}
                    className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      segment === key
                        ? "bg-white text-blue-700 shadow-sm"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {label} ({count})
                  </button>
                ))}
              </div> */}
              <div className="relative w-full sm:w-auto sm:min-w-[220px] sm:flex-1">
                <MagnifyingGlass
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title or bug number"
                  aria-label="Search findings"
                  className="bg-white pl-9"
                />
              </div>
              <Filter
                label="Status"
                value={status}
                onChange={setStatus}
                options={[
                  [IN_PROGRESS, "In progress"],
                  ...STATUSES.map((s) => [s, s]),
                ]}
              />
            </div>

            {rows.length > 0 ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <FindingTable
                  rows={pager.pageRows}
                  showMine={segment === "all"}
                  onOpen={setOpenId}
                />
                <FindingCards
                  rows={pager.pageRows}
                  showMine={segment === "all"}
                  onOpen={setOpenId}
                />
                <TablePager {...pager} />
              </div>
            ) : sourceCount > 0 ? (
              <Message
                title="No matching findings"
                action={
                  <Button variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              >
                Try another keyword or filter.
              </Message>
            ) : segment === "mine" ? (
              <Message
                title="You have not reported anything yet"
                action={reportButton}
              >
                Found a problem? Send it here and follow its progress.
              </Message>
            ) : (
              <Message title="No findings yet">
                Findings from your projects will appear here.
              </Message>
            )}
          </>
        )}
      </main>

      {drawers}
    </div>
  );
}

function ProjectPicker({ projects, findings, onPick }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full table-fixed text-sm">
        <thead className="border-b border-slate-200 text-left text-xs text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium">Project</th>
            <th className="hidden w-[130px] px-4 py-3 font-medium sm:table-cell">
              My reports
            </th>
            <th className="w-[110px] px-4 py-3 font-medium">Not closed</th>
            <th className="w-[100px] px-4 py-3 font-medium">UAT</th>
            <th className="w-10">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {projects.map((p) => {
            const mine = findings.filter(
              (f) => f.project_id === p.id && f.is_mine,
            );
            return (
              <tr
                key={p.id}
                onClick={() => onPick(p.id)}
                className="cursor-pointer hover:bg-slate-50"
                data-testid={`portal-project-${p.id}`}
              >
                <td className="px-4 py-3">
                  <button
                    type="button"
                    className="flex max-w-full items-center gap-2 text-left font-medium text-slate-900"
                    title={p.name}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: p.color || "#94a3b8" }}
                    />
                    <span className="truncate">{p.name}</span>
                  </button>
                </td>
                <td className="hidden px-4 py-3 tabular-nums text-slate-600 sm:table-cell">
                  {mine.length}
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-600">
                  {mine.filter((f) => f.status !== "Closed").length}
                </td>
                <td className="px-4 py-3">
                  {p.uat_active ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                      Active
                    </span>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                <td className="pr-4 text-slate-400">
                  <CaretRight size={16} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Filter({ label, value, onChange, options }) {
  return (
    <div className="min-w-[140px] flex-1 sm:w-[170px] sm:flex-none">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="bg-white" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{label}: All</SelectItem>
          {options.map(([key, text]) => (
            <SelectItem key={key} value={key}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Message({ title, children, action }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
      {title && <div className="font-semibold text-slate-900">{title}</div>}
      <div className="mt-1 text-sm text-slate-500">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function MineTag() {
  return (
    <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
      Mine
    </span>
  );
}

// API hanya membuka detail temuan milik sendiri, jadi baris lain tidak bisa diklik.
function FindingTable({ rows, showMine, onOpen }) {
  return (
    <table className="hidden w-full table-fixed text-sm md:table">
      <thead className="border-b border-slate-200 text-left text-xs text-slate-500">
        <tr>
          <th className="px-4 py-3 font-medium">Finding</th>
          <th className="w-[22%] px-4 py-3 font-medium">Project</th>
          <th className="w-[100px] px-4 py-3 font-medium">Category</th>
          <th className="w-[160px] px-4 py-3 font-medium">Status</th>
          <th className="w-[125px] px-4 py-3 font-medium">Reported</th>
          <th className="w-10">
            <span className="sr-only">Open</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((f) => (
          <tr
            key={f.id}
            onClick={f.is_mine ? () => onOpen(f.id) : undefined}
            className={f.is_mine ? "cursor-pointer hover:bg-slate-50" : ""}
            data-testid={`portal-row-${f.id}`}
          >
            <td className="px-4 py-3">
              {f.is_mine ? (
                <button
                  type="button"
                  className="block max-w-full truncate text-left font-medium text-slate-900"
                  title={f.title}
                >
                  {f.title}
                </button>
              ) : (
                <div className="truncate text-slate-700" title={f.title}>
                  {f.title}
                </div>
              )}
              <div className="mt-0.5 text-xs text-slate-500">
                {f.bug_ref}
                {showMine && f.is_mine && <MineTag />}
              </div>
            </td>
            <td className="px-4 py-3">
              <div className="truncate text-slate-700" title={f.project_name}>
                {f.project_name}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {envLabel(f.environment)}
              </div>
            </td>
            <td className="px-4 py-3">
              <KategoriText kategori={f.kategori} />
            </td>
            <td className="px-4 py-3">
              <StatusBadge status={f.status} />
            </td>
            <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">
              {formatDate(f.found_at)}
            </td>
            <td className="pr-4 text-slate-400">
              {f.is_mine && <CaretRight size={16} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FindingCards({ rows, showMine, onOpen }) {
  return (
    <ul className="divide-y divide-slate-100 md:hidden">
      {rows.map((f) => {
        const Tag = f.is_mine ? "button" : "div";
        return (
          <li key={f.id}>
            <Tag
              {...(f.is_mine && {
                type: "button",
                onClick: () => onOpen(f.id),
              })}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left ${
                f.is_mine ? "active:bg-slate-50" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="break-words text-sm font-medium text-slate-900">
                  {f.title}
                </div>
                <div className="mt-0.5 break-words text-xs text-slate-500">
                  {f.bug_ref} · {f.project_name} · {envLabel(f.environment)}
                  {showMine && f.is_mine && <MineTag />}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <StatusBadge status={f.status} />
                  <KategoriText kategori={f.kategori} />
                  <span className="tabular-nums">{formatDate(f.found_at)}</span>
                </div>
              </div>
              {f.is_mine && (
                <CaretRight size={16} className="shrink-0 text-slate-400" />
              )}
            </Tag>
          </li>
        );
      })}
    </ul>
  );
}
