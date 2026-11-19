import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { fetchDailyTasks, fetchProjects, fetchTeam, updateTask } from "@/lib/api";
import { TASK_STATUSES, TASK_STATUS_COLORS, taskStatus } from "@/lib/constants";
import TaskStatusToggle from "@/components/TaskStatusToggle";
import { isoToday, isEvening, plural, summarizeByMember } from "@/lib/dailyReport";
import { daysBetween } from "@/lib/insights";
import DailyReportDialog from "@/components/DailyReportDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Warning, Moon, X, CaretLeft, CaretRight } from "@phosphor-icons/react";

const GROUP_BY = [
  { value: "project", label: "Project" },
  { value: "member", label: "Member" },
  { value: "status", label: "Status" },
];

const GROUP_BY_KEY = "daily-tasks-group-by";
const MEMBERS_OPEN_KEY = "daily-tasks-members-open";

// "day": what was registered or touched on one date (stand-up / today).
// "until": everything created up to a date — the running list of what is
// still open per member and project.
const MODES = [
  { value: "day", label: "Day" },
  { value: "until", label: "Open until" },
  { value: "week", label: "Week grid" },
];

// Local formatting throughout: these are calendar days, and toISOString()
// would shift them a day west of the date line.
const toIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;

/** The Monday on or before a date. */
const mondayOf = (iso) => {
  const d = iso ? new Date(`${iso}T00:00:00`) : new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toIso(d);
};

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return toIso(d);
};

const weekDays = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

const dayLabel = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return {
    dow: d.toLocaleDateString("en-GB", { weekday: "short" }),
    day: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
  };
};

// The day a task is FOR. Since migration 008 that is an explicit column;
// created_at remains only as a fallback for anything written before it.
const workedOn = (t) => (t.work_date || t.created_at || "").slice(0, 10);

const readGroupBy = () => {
  try {
    const v = localStorage.getItem(GROUP_BY_KEY);
    return GROUP_BY.some((g) => g.value === v) ? v : "project";
  } catch {
    return "project";
  }
};

// Whether the team strip starts open. Expanded is the default — it is also a
// filter, so it should not be hidden until someone decides they want the room.
const readMembersOpen = () => {
  try {
    return localStorage.getItem(MEMBERS_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
};

function MemberChip({ m, active, dimmed, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`bg-white border rounded-sm px-3 py-2 flex items-center gap-2 text-left transition-colors ${
        active
          ? "border-[#0033CC] ring-1 ring-[#0033CC] bg-[#0033CC]/5"
          : "border-slate-200 hover:border-slate-400"
      } ${dimmed ? "opacity-50" : ""}`}
      data-testid={`daily-member-${m.id}`}
      aria-pressed={active}
    >
      <Avatar name={m.name} color={m.color} size="w-6 h-6" />
      <div className="leading-tight">
        <div className="text-xs font-semibold text-slate-900">{m.name}</div>
        <div className="text-[10px] font-mono text-slate-500">
          {plural(m.total || 0, "task")} · {m.counts?.Incomplete || 0} open
          {m.blocked > 0 ? ` · ${m.blocked} blocked` : ""}
        </div>
      </div>
    </button>
  );
}

function Avatar({ name, color, size = "w-5 h-5", title }) {
  return (
    <div
      className={`${size} rounded-sm shrink-0 flex items-center justify-center text-[9px] font-bold text-white font-mono`}
      style={{ backgroundColor: color || "#64748B" }}
      title={title}
    >
      {(name || "—").slice(0, 2).toUpperCase()}
    </div>
  );
}

function ProjectTag({ code, color, title }) {
  return (
    <span
      className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold text-white font-mono shrink-0"
      style={{ backgroundColor: color || "#64748B" }}
      title={title}
    >
      {code || "—"}
    </span>
  );
}

/** One task row. Which context columns show depends on how the list is grouped. */
function TaskLine({ task: t, showAssignee = true, showItem = false, showAge = false, onStatus }) {
  const age = showAge && workedOn(t) ? daysBetween(workedOn(t), isoToday()) : null;
  return (
    <div
      className="px-4 py-2 flex items-center gap-3 text-sm"
      data-testid={`daily-task-${t.id}`}
    >
      {showAssignee && (
        <Avatar
          name={t.assignee_name}
          color={t.assignee_color}
          title={`${t.assignee_name} · ${t.assignee_role}`}
        />
      )}
      {showItem && (
        <>
          <ProjectTag code={t.project_code} color={t.project_color} title={t.project_name} />
          <span
            className="font-mono text-[10px] font-bold text-slate-500 shrink-0"
            title={t.item_title}
          >
            {t.item_wb_ref}
          </span>
        </>
      )}
      <span className="text-slate-900 flex-1 truncate">{t.title}</span>

      {t.blocker && (
        <span
          className="flex items-center gap-1 text-[10px] font-mono text-amber-700 bg-amber-50 border border-amber-200 rounded-sm px-1.5 py-0.5 max-w-xs truncate"
          title={t.blocker}
        >
          <Warning size={11} />
          {t.blocker}
        </span>
      )}

      {age != null && t.status !== "Complete" && (
        <span
          className={`text-[10px] font-mono rounded-sm px-1 py-0.5 shrink-0 ${
            age >= 7 ? "bg-amber-50 text-amber-800 font-bold" : "text-slate-500"
          }`}
          title={`Work date ${workedOn(t)}`}
          data-testid={`daily-task-age-${t.id}`}
        >
          {age === 0 ? "today" : `${age}d open`}
        </span>
      )}

      <TaskStatusToggle
        status={t.status}
        onChange={(next) => onStatus(t, next)}
        className="w-28"
        testId={`daily-task-status-${t.id}`}
      />
    </div>
  );
}

function GroupHeader({ children, count }) {
  return (
    <div className="flex items-center gap-3 mb-2">
      {children}
      <div className="flex-1 h-px bg-slate-200" />
      <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
        {plural(count, "task")}
      </span>
    </div>
  );
}

export default function DailyTasks() {
  const [tasks, setTasks] = useState([]);
  const [team, setTeam] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [mode, setMode] = useState("day");
  const [date, setDate] = useState(isoToday());
  const [until, setUntil] = useState(isoToday());
  const [weekStart, setWeekStart] = useState(() => mondayOf());
  const [search, setSearch] = useState("");
  const [memberId, setMemberId] = useState(null);
  const [projectId, setProjectId] = useState("all");
  const [status, setStatus] = useState(null);
  const [groupBy, setGroupBy] = useState(readGroupBy);
  const [reportOpen, setReportOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(readMembersOpen);

  useEffect(() => {
    Promise.all([fetchTeam(), fetchProjects()]).then(([t, p]) => {
      setTeam(t);
      setProjects(p);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(GROUP_BY_KEY, groupBy);
    } catch {
      /* per-viewer convenience only */
    }
  }, [groupBy]);

  useEffect(() => {
    try {
      localStorage.setItem(MEMBERS_OPEN_KEY, membersOpen ? "1" : "0");
    } catch {
      /* per-viewer convenience only */
    }
  }, [membersOpen]);

  // Date and project narrow what is fetched. Member and status are filtered
  // here instead, so their chips keep showing every option with its count.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchDailyTasks({
      ...(mode === "day" && date ? { date } : {}),
      ...(mode === "week" ? { from: weekStart, to: addDays(weekStart, 6) } : {}),
      ...(projectId !== "all" ? { project_id: projectId } : {}),
    })
      .then((rows) => !cancelled && setTasks(rows.map((t) => ({ ...t, status: taskStatus(t.status) }))))
      .catch(() => !cancelled && setTasks([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [mode, date, weekStart, projectId]);

  const scoped = useMemo(
    () => (mode === "until" ? tasks.filter((t) => workedOn(t) <= until) : tasks),
    [tasks, mode, until],
  );

  // "Hasn't updated" only means something for a single day across every
  // project; otherwise list just the members who have tasks in scope.
  const members = useMemo(() => {
    const all = summarizeByMember(scoped, team);
    return mode === "day" && projectId === "all" && date ? all : all.filter((m) => m.updated);
  }, [scoped, team, mode, projectId, date]);
  const updatedMembers = members.filter((m) => m.updated);
  const missingMembers = members.filter((m) => !m.updated);

  // What the collapsed strip says instead of showing every chip.
  const memberTotals = updatedMembers.reduce(
    (acc, m) => ({
      open: acc.open + (m.counts.Incomplete || 0),
      blocked: acc.blocked + (m.blocked || 0),
    }),
    { open: 0, blocked: 0 },
  );

  // Kept visible while collapsed so the filter in force is never invisible.
  // The last fallback covers a member who is filtered out of scope entirely.
  const activeMember =
    memberId == null
      ? null
      : members.find((m) => m.id === memberId) ||
        (() => {
          const t = team.find((x) => x.id === memberId);
          return t ? { ...t, total: 0, counts: {}, blocked: 0 } : null;
        })();

  const memberTasks = useMemo(
    () => (memberId == null ? scoped : scoped.filter((t) => t.assignee_id === memberId)),
    [scoped, memberId],
  );

  const statusCounts = useMemo(() => {
    const c = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0]));
    memberTasks.forEach((t) => (c[t.status] = (c[t.status] || 0) + 1));
    return c;
  }, [memberTasks]);

  const visible = useMemo(
    () => (status == null ? memberTasks : memberTasks.filter((t) => t.status === status)),
    [memberTasks, status],
  );

  // Project -> backlog item -> tasks, which is how the board is read out loud
  // in a stand-up.
  const byProject = useMemo(() => {
    const map = new Map();
    visible.forEach((t) => {
      const pk = t.project_id ?? "none";
      if (!map.has(pk)) {
        map.set(pk, {
          key: pk,
          name: t.project_name,
          code: t.project_code,
          color: t.project_color,
          items: new Map(),
        });
      }
      const proj = map.get(pk);
      if (!proj.items.has(t.backlog_item_id)) {
        proj.items.set(t.backlog_item_id, {
          id: t.backlog_item_id,
          wbRef: t.item_wb_ref,
          title: t.item_title,
          status: t.item_status,
          tasks: [],
        });
      }
      proj.items.get(t.backlog_item_id).tasks.push(t);
    });
    return [...map.values()]
      .map((p) => ({ ...p, items: [...p.items.values()] }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [visible]);

  const byMember = useMemo(
    () => summarizeByMember(visible, []).filter((m) => m.total > 0),
    [visible],
  );

  const byStatus = useMemo(
    () =>
      TASK_STATUSES.map((s) => ({ status: s, tasks: visible.filter((t) => t.status === s) })).filter(
        (g) => g.tasks.length > 0,
      ),
    [visible],
  );

  const setTaskStatus = async (task, next) => {
    const previous = tasks;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
    try {
      await updateTask(task.id, { status: next });
    } catch {
      setTasks(previous);
      toast.error("Could not update task");
    }
  };

  const filtered =
    memberId != null || projectId !== "all" || status != null || (mode === "day" && !!date);

  const switchMode = (next) => {
    if (next === mode) return;
    setMode(next);
    // Open-until is for chasing what is left, so start on the open tasks.
    setStatus(next === "until" ? "Incomplete" : null);
  };
  const selectedMember = members.find((m) => m.id === memberId);

  return (
    <div className="space-y-4" data-testid="daily-page">
      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-sm p-4 flex items-center gap-3 flex-wrap">
        <div className="flex rounded-sm border border-slate-200 overflow-hidden" data-testid="daily-mode">
          {MODES.map((m) => (
            <button
              type="button"
              key={m.value}
              onClick={() => switchMode(m.value)}
              className={`px-3 h-9 text-xs font-semibold ${
                mode === m.value ? "bg-[#0033CC] text-white" : "bg-white text-slate-600 hover:bg-slate-50"
              }`}
              aria-pressed={mode === m.value}
              data-testid={`daily-mode-${m.value}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        {mode === "week" ? (
          <>
            <div className="flex items-center rounded-sm border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setWeekStart(addDays(weekStart, -7))}
                className="px-2.5 h-9 text-slate-500 hover:bg-slate-50"
                data-testid="daily-week-prev"
                title="Previous week"
              >
                <CaretLeft size={14} weight="bold" />
              </button>
              <span
                className="px-3 h-9 flex items-center text-xs font-mono text-slate-700 whitespace-nowrap"
                data-testid="daily-week-range"
              >
                {dayLabel(weekStart).day} – {dayLabel(addDays(weekStart, 6)).day}{" "}
                {new Date(`${weekStart}T00:00:00`).getFullYear()}
              </span>
              <button
                type="button"
                onClick={() => setWeekStart(addDays(weekStart, 7))}
                className="px-2.5 h-9 text-slate-500 hover:bg-slate-50"
                data-testid="daily-week-next"
                title="Next week"
              >
                <CaretRight size={14} weight="bold" />
              </button>
            </div>
            <Button
              variant="outline"
              className="rounded-sm h-9 text-xs"
              onClick={() => setWeekStart(mondayOf())}
              data-testid="daily-week-today"
            >
              Jump to today
            </Button>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name…"
              className={`rounded-sm h-9 w-44 text-xs ${
                search ? "border-[#0033CC] bg-[#0033CC]/5" : ""
              }`}
              data-testid="daily-week-search"
            />
          </>
        ) : (
          <>
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
              {mode === "day" ? "Date" : "Created up to"}
            </div>
            <Input
              type="date"
              value={mode === "day" ? date : until}
              onChange={(e) =>
                mode === "day" ? setDate(e.target.value) : setUntil(e.target.value || isoToday())
              }
              className={`rounded-sm h-9 w-40 font-mono text-xs ${
                mode === "until" || date ? "border-[#0033CC] bg-[#0033CC]/5" : ""
              }`}
              data-testid="daily-date"
            />
            <Button
              variant="outline"
              className="rounded-sm h-9 text-xs"
              onClick={() => (mode === "day" ? setDate(isoToday()) : setUntil(isoToday()))}
              data-testid="daily-today"
            >
              Today
            </Button>
          </>
        )}

        <div className="h-6 w-px bg-slate-200" />

        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className={`rounded-sm h-9 text-xs border px-2 bg-white ${
            projectId !== "all" ? "border-[#0033CC] bg-[#0033CC]/5" : "border-slate-200"
          }`}
          data-testid="daily-project"
        >
          <option value="all">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.code ? `${p.code} · ` : ""}
              {p.name}
            </option>
          ))}
        </select>

        {filtered && (
          <Button
            variant="ghost"
            className="rounded-sm h-9 text-xs text-slate-500"
            onClick={() => {
              if (mode === "day") setDate("");
              setMemberId(null);
              setProjectId("all");
              setStatus(null);
            }}
            data-testid="daily-clear"
          >
            Show all
          </Button>
        )}

        <div className="ml-auto flex items-center gap-3">
          <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
            {plural(visible.length, "task")} · {plural(updatedMembers.length, "member")}
          </span>
          {mode === "day" && date && (
            <Button
              variant={isEvening() && date === isoToday() ? "default" : "outline"}
              className={`rounded-sm h-9 text-xs ${
                isEvening() && date === isoToday()
                  ? "bg-[#0033CC] hover:bg-[#0028A3]"
                  : ""
              }`}
              onClick={() => setReportOpen(true)}
              data-testid="daily-report-open"
            >
              <Moon size={14} className="mr-1.5" />
              Evening report
            </Button>
          )}
        </div>
      </div>

      {/* Member chips — click to filter, click again to clear */}
      {members.length > 0 && (
        <div className="space-y-2" data-testid="daily-members">
          {/* Nothing to fold away on a day nobody has logged yet: the strip is
              then only the red "no update" line, which stays put. */}
          {updatedMembers.length > 0 && (
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => setMembersOpen((v) => !v)}
                className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-slate-500 hover:text-slate-900 transition-colors"
                aria-expanded={membersOpen}
                data-testid="daily-members-toggle"
              >
                <CaretRight
                  size={11}
                  weight="bold"
                  className={`transition-transform ${membersOpen ? "rotate-90" : ""}`}
                />
                Team · {plural(updatedMembers.length, "member")} · {memberTotals.open} open
                {memberTotals.blocked > 0 ? ` · ${memberTotals.blocked} blocked` : ""}
              </button>

              {/* Collapsed, the counts above stand in for the chips — but the
                  missing-update warning and an active filter are signals that
                  must not disappear with them. */}
              {!membersOpen && missingMembers.length > 0 && (
                <span className="text-[10px] font-mono uppercase tracking-widest text-red-600 font-bold">
                  {missingMembers.length} no update
                </span>
              )}
              {!membersOpen && activeMember && (
                <MemberChip
                  m={activeMember}
                  active
                  onClick={() => setMemberId(null)}
                />
              )}
            </div>
          )}

          {membersOpen && updatedMembers.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {updatedMembers.map((m) => (
                <MemberChip
                  key={m.id}
                  m={m}
                  active={memberId === m.id}
                  dimmed={memberId != null && memberId !== m.id}
                  onClick={() => setMemberId(memberId === m.id ? null : m.id)}
                />
              ))}
            </div>
          )}

          {missingMembers.length > 0 && (membersOpen || updatedMembers.length === 0) && (
            <div
              className="flex items-center gap-2 flex-wrap text-xs"
              data-testid="daily-not-updated"
            >
              <span className="text-[10px] font-mono uppercase tracking-widest text-red-600 font-bold">
                No update {date === isoToday() ? "yet" : "that day"} · {missingMembers.length}
              </span>
              {missingMembers.map((m) => (
                <span
                  key={m.id}
                  className="flex items-center gap-1.5 border border-dashed border-red-200 bg-red-50 text-red-700 rounded-sm px-2 py-1"
                  title={m.role}
                  data-testid={`daily-missing-${m.id}`}
                >
                  <Avatar name={m.name} color={m.color} size="w-4 h-4" />
                  {m.name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Status chips + view switch */}
      <div className="flex items-center gap-2 flex-wrap" data-testid="daily-statuses">
        {TASK_STATUSES.map((s) => {
          const c = TASK_STATUS_COLORS[s];
          const active = status === s;
          return (
            <button
              type="button"
              key={s}
              onClick={() => setStatus(active ? null : s)}
              className={`flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-mono transition-opacity ${
                status != null && !active ? "opacity-40" : ""
              } ${active ? "ring-1" : ""}`}
              style={{
                backgroundColor: c.bg,
                color: c.text,
                borderColor: active ? c.dot : "transparent",
                "--tw-ring-color": c.dot,
              }}
              data-testid={`daily-status-${s.replace(/\s+/g, "-").toLowerCase()}`}
              aria-pressed={active}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c.dot }} />
              {s}
              <span className="font-bold">{statusCounts[s] || 0}</span>
            </button>
          );
        })}

        {(memberId != null || status != null) && (
          <button
            type="button"
            onClick={() => {
              setMemberId(null);
              setStatus(null);
            }}
            className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 px-1"
            data-testid="daily-clear-chips"
          >
            <X size={12} />
            {[selectedMember?.name, status].filter(Boolean).join(" · ")}
          </button>
        )}

        <div className={`ml-auto items-center gap-2 ${mode === "week" ? "hidden" : "flex"}`}>
          <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
            View by
          </span>
          <div className="flex rounded-sm border border-slate-200 bg-white overflow-hidden">
            {GROUP_BY.map((g) => (
              <button
                type="button"
                key={g.value}
                onClick={() => setGroupBy(g.value)}
                className={`px-3 h-8 text-xs font-semibold ${
                  groupBy === g.value
                    ? "bg-[#0033CC] text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
                data-testid={`daily-view-${g.value}`}
                aria-pressed={groupBy === g.value}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-sm p-8 text-center text-sm text-slate-400">
          Loading…
        </div>
      ) : mode === "week" ? (
        <WeekGrid
          tasks={visible}
          team={team}
          weekStart={weekStart}
          search={search}
          memberId={memberId}
          onMember={setMemberId}
        />
      ) : visible.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-sm p-8 text-center text-sm text-slate-400">
          No tasks{" "}
          {mode === "until" ? `created up to ${until}` : date ? `touched on ${date}` : "found"}
          {memberId != null || status != null ? " for this filter" : ""}.
        </div>
      ) : groupBy === "member" ? (
        /* Member -> tasks */
        <div className="space-y-4">
          {byMember.map((m) => (
            <div key={m.id} data-testid={`daily-group-member-${m.id}`}>
              <GroupHeader count={m.total}>
                <Avatar name={m.name} color={m.color} size="w-6 h-6" />
                <h2 className="font-display font-black text-base tracking-tight text-slate-900">
                  {m.name}
                </h2>
                <span className="text-xs text-slate-500">{m.role}</span>
                {m.blocked > 0 && (
                  <span className="text-[10px] font-mono text-amber-700">
                    {m.blocked} blocked
                  </span>
                )}
              </GroupHeader>
              <div className="bg-white border border-slate-200 rounded-sm divide-y divide-slate-100">
                {m.tasks.map((t) => (
                  <TaskLine
                    key={t.id}
                    task={t}
                    showAssignee={false}
                    showItem
                    showAge={mode === "until"}
                    onStatus={setTaskStatus}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : groupBy === "status" ? (
        /* Status -> tasks */
        <div className="space-y-4">
          {byStatus.map((g) => {
            const c = TASK_STATUS_COLORS[g.status];
            return (
              <div
                key={g.status}
                data-testid={`daily-group-status-${g.status.replace(/\s+/g, "-").toLowerCase()}`}
              >
                <GroupHeader count={g.tasks.length}>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.dot }} />
                  <h2 className="font-display font-black text-base tracking-tight text-slate-900">
                    {g.status}
                  </h2>
                </GroupHeader>
                <div
                  className="bg-white border border-slate-200 rounded-sm divide-y divide-slate-100 border-l-2"
                  style={{ borderLeftColor: c.dot }}
                >
                  {g.tasks.map((t) => (
                    <TaskLine key={t.id} task={t} showItem showAge={mode === "until"}
                    onStatus={setTaskStatus} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Project -> backlog item -> tasks */
        <div className="space-y-4">
          {byProject.map((proj) => (
            <div key={proj.key} data-testid={`daily-project-${proj.code || proj.key}`}>
              <GroupHeader count={proj.items.reduce((a, i) => a + i.tasks.length, 0)}>
                <ProjectTag code={proj.code} color={proj.color} />
                <h2 className="font-display font-black text-base tracking-tight text-slate-900">
                  {proj.name}
                </h2>
              </GroupHeader>

              <div className="space-y-2">
                {proj.items.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-sm overflow-hidden"
                  >
                    <div className="flex items-center gap-3 bg-slate-50 px-4 py-2 border-b border-slate-200">
                      <span className="font-mono text-[10px] font-bold text-slate-500">
                        {item.wbRef}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {item.title}
                      </span>
                      <div className="flex-1" />
                      <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
                        {item.status}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {item.tasks.map((t) => (
                        <TaskLine key={t.id} task={t} showAge={mode === "until"}
                    onStatus={setTaskStatus} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <DailyReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        date={date}
        members={members}
      />
    </div>
  );
}

/**
 * The week at a glance: one row per person, one column per day, every task
 * they logged in the cell, and the week's task count on the right.
 *
 * It answers the question the day view cannot — who went quiet, and on which
 * days — so empty cells are tinted rather than left blank. The task count is
 * the total, not hours: this system tracks tasks, and estimated/actual hours
 * are optional and mostly unfilled, so a column of zeroes would say nothing.
 */
function WeekGrid({ tasks, team, weekStart, search, memberId, onMember }) {
  const days = weekDays(weekStart);
  const today = isoToday();

  // member -> day -> tasks
  const grid = useMemo(() => {
    const map = new Map();
    tasks.forEach((t) => {
      const key = t.assignee_id ?? "none";
      if (!map.has(key)) map.set(key, new Map());
      const day = workedOn(t);
      const byDay = map.get(key);
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(t);
    });
    return map;
  }, [tasks]);

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return team
      .filter((m) => m.is_active !== false)
      .filter((m) => (memberId == null ? true : m.id === memberId))
      .filter((m) => (needle ? (m.name || "").toLowerCase().includes(needle) : true))
      .map((m) => {
        const byDay = grid.get(m.id) || new Map();
        // Count only the seven days on screen. An API build without the
        // from/to filter returns everything, and the totals must still match
        // the columns rather than silently counting other weeks.
        const all = days.flatMap((d) => byDay.get(d) || []);
        return {
          ...m,
          byDay,
          total: all.length,
          done: all.filter((t) => taskStatus(t.status) === "Complete").length,
        };
      })
      .sort((a, b) => b.total - a.total || (a.name || "").localeCompare(b.name || ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, grid, search, memberId, weekStart]);

  const perDay = days.map((d) =>
    rows.reduce((n, r) => n + (r.byDay.get(d)?.length || 0), 0)
  );
  const weekTotal = rows.reduce((n, r) => n + r.total, 0);

  if (rows.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-sm p-8 text-center text-sm text-slate-400">
        No members match this filter.
      </div>
    );
  }

  return (
    <div
      className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm"
      data-testid="daily-week-grid"
    >
      <table className="w-full min-w-[78rem] table-fixed border-collapse text-xs">
        <colgroup>
          <col style={{ width: "11rem" }} />
          {days.map((d) => (
            <col
              key={d}
              style={{ width: "calc((100% - 17.5rem) / 7)" }}
            />
          ))}
          <col style={{ width: "6.5rem" }} />
        </colgroup>
        <thead>
          <tr className="bg-slate-50">
            <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-3 py-3 text-left font-mono text-[10px] uppercase tracking-widest text-slate-500">
              Name
            </th>
            {days.map((d) => {
              const { dow, day } = dayLabel(d);
              const isToday = d === today;
              return (
                <th
                  key={d}
                  className={`border-b border-r border-slate-200 px-2.5 py-3 text-left ${
                    isToday ? "bg-blue-50" : ""
                  }`}
                >
                  <div
                    className={`font-mono uppercase tracking-widest text-[10px] ${
                      isToday ? "text-[#0033CC] font-bold" : "text-slate-500"
                    }`}
                  >
                    {dow}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700">{day}</div>
                </th>
              );
            })}
            <th className="border-b border-slate-200 px-3 py-3 text-right font-mono text-[10px] uppercase tracking-widest text-slate-500">
              Total tasks
            </th>
          </tr>
        </thead>

        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-testid={`week-row-${r.id}`} className="align-top">
              <td className="sticky left-0 z-10 bg-white px-3 py-2 border-b border-r border-slate-200">
                <button
                  type="button"
                  onClick={() => onMember(memberId === r.id ? null : r.id)}
                  className="flex items-center gap-2 text-left w-full"
                  title="Filter to this person"
                >
                  <Avatar name={r.name} color={r.avatar_color} size="w-6 h-6" />
                  <span className="leading-tight min-w-0">
                    <span className="block text-xs font-semibold text-slate-900 truncate">
                      {r.name}
                    </span>
                    <span className="block text-[10px] font-mono text-slate-500 truncate">
                      {r.role}
                    </span>
                  </span>
                </button>
              </td>

              {days.map((d) => {
                const cell = r.byDay.get(d) || [];
                return (
                  <td
                    key={d}
                    className={`border-b border-r border-slate-200 px-2.5 py-2.5 ${
                      cell.length === 0 ? "bg-rose-50/70" : ""
                    }`}
                    data-testid={`week-cell-${r.id}-${d}`}
                  >
                    {cell.length === 0 ? (
                      <span className="text-rose-300 font-mono text-[11px]">—</span>
                    ) : (
                      <div className="space-y-1">
                        {cell.slice(0, 4).map((t) => {
                          const done = taskStatus(t.status) === "Complete";
                          return (
                            <div key={t.id} className="flex items-start gap-1.5" title={t.title}>
                              <span
                                className={`w-1.5 h-1.5 rounded-full mt-1 shrink-0 ${
                                  done ? "bg-emerald-500" : "bg-blue-500"
                                }`}
                              />
                              <span
                                className="text-[11px] leading-[1.4] text-slate-700"
                                style={{
                                  display: "-webkit-box",
                                  WebkitBoxOrient: "vertical",
                                  WebkitLineClamp: 3,
                                  overflow: "hidden",
                                }}
                              >
                                {t.title}
                              </span>
                              {t.blocker && (
                                <Warning size={11} className="text-amber-600 shrink-0 mt-0.5" />
                              )}
                            </div>
                          );
                        })}
                        {cell.length > 4 && (
                          <div className="text-[10px] font-mono text-slate-400">
                            +{cell.length - 4} more
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                );
              })}

              <td className="px-3 py-2 border-b border-slate-200 text-right">
                <div className="text-sm font-bold text-slate-900 tabular-nums">{r.total}</div>
                <div className="text-[10px] font-mono text-slate-500">{r.done} done</div>
              </td>
            </tr>
          ))}
        </tbody>

        <tfoot>
          <tr className="bg-slate-50 font-semibold">
            <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2 border-r border-slate-200 font-mono uppercase tracking-widest text-[10px] text-slate-500">
              Per day
            </td>
            {perDay.map((n, i) => (
              <td
                key={days[i]}
                className="px-2 py-2 border-r border-slate-200 text-slate-700 tabular-nums"
                data-testid={`week-total-${days[i]}`}
              >
                {n}
              </td>
            ))}
            <td
              className="px-3 py-2 text-right text-sm font-bold text-slate-900 tabular-nums"
              data-testid="week-total-all"
            >
              {weekTotal}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
