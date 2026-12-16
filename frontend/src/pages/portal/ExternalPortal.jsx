import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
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
import PortalFindingDrawer from "@/components/external/PortalFindingDrawer";
import PortalReportDrawer from "@/components/external/PortalReportDrawer";
import StatusBadge, {
  formatDate,
  KategoriText,
  STATUSES,
} from "@/components/external/StatusBadge";
import { envLabel, TELEGRAM_BOT_URL } from "@/lib/constants";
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
  const [projectId, setProjectId] = useState(ALL);
  const [environment, setEnvironment] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [openId, setOpenId] = useState(null);
  const signedIn = !!getExternalToken();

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
    const refresh = () =>
      fetchExternalFindings()
        .then(setFindings)
        .catch(() => {});
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [signedIn]);

  const mine = useMemo(() => findings.filter((f) => f.is_mine), [findings]);
  const notifications = useNotifications(me?.id, mine, openId);
  const countMine = (value) =>
    mine.filter((f) => matchesStatus(f, value)).length;

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (segment === "mine" ? mine : findings).filter(
      (f) =>
        (!query ||
          `${f.title} ${f.bug_ref || ""}`.toLowerCase().includes(query)) &&
        (projectId === ALL || f.project_id === Number(projectId)) &&
        (environment === ALL || f.environment === environment) &&
        matchesStatus(f, status),
    );
  }, [findings, mine, segment, search, projectId, environment, status]);

  const pager = usePagination(
    rows,
    [segment, search, projectId, environment, status].join("|"),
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
    setProjectId(ALL);
    setEnvironment(ALL);
    setStatus(ALL);
  };

  // Filter lain dikosongkan supaya jumlah baris sama dengan angka di KPI.
  const kpiFilter = (value) => {
    const active =
      segment === "mine" &&
      status === value &&
      !search.trim() &&
      projectId === ALL &&
      environment === ALL;
    return {
      active: active && value !== ALL,
      onClick: () => {
        clearFilters();
        setSegment("mine");
        setStatus(active ? ALL : value);
      },
    };
  };

  const reportButton = (
    <Button
      className="bg-blue-600 hover:bg-blue-700"
      onClick={() => setReporting(true)}
      data-testid="portal-report"
    >
      <Plus size={16} className="mr-1.5" />
      Report a finding
    </Button>
  );

  const sourceCount = segment === "mine" ? mine.length : findings.length;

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
            <h1 className="break-words text-2xl font-semibold text-slate-900">
              {me?.name ? `Hi, ${me.name}` : "Reporter Portal"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Track the issues you reported and their progress.
            </p>
          </div>
          {!loading && !error && projects.length > 0 && reportButton}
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
        ) : (
          <>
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
              <div className="flex w-full rounded-lg bg-slate-100 p-1 sm:w-auto">
                {[
                  ["mine", "My reports", mine.length],
                  ["all", "All findings", findings.length],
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
              </div>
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
              {projects.length > 1 && (
                <Filter
                  label="Project"
                  value={projectId}
                  onChange={setProjectId}
                  options={projects.map((p) => [String(p.id), p.name])}
                />
              )}
              <Filter
                label="Environment"
                value={environment}
                onChange={setEnvironment}
                options={ENVIRONMENTS.map((env) => [env, envLabel(env)])}
              />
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

      {reporting && (
        <PortalReportDrawer
          projects={projects}
          findings={findings}
          onClose={() => setReporting(false)}
          onCreated={() => {
            setReporting(false);
            // Supaya laporan baru langsung terlihat.
            clearFilters();
            setSegment("mine");
            load();
          }}
        />
      )}
      {openId && (
        <PortalFindingDrawer
          findingId={openId}
          summary={findings.find((f) => f.id === openId)}
          onClose={() => setOpenId(null)}
        />
      )}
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
