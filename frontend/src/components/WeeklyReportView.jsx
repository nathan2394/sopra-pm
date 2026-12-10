import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { taskStatus } from "@/lib/constants";
import WeeklyRecordings from "@/components/WeeklyRecordings";

// Stable identity: a fresh [] each render would re-run effects keyed on it.
const NO_PRESENTATIONS = [];

/**
 * The weekly management report, shared by the signed-in page (/weekly) and the
 * public link (/report/weekly) so both show exactly the same thing.
 *
 * Reading order is deliberate: the numbers, then what needs a decision, then
 * what landed, then the composition charts. Task-level detail stays hidden
 * until a bar is clicked, so the summary itself stays short.
 */

// Validated against the light chart surface with the palette checker:
// deutan ΔE 29.3, tritan 15.0, normal 32.0 — all above the separation floor.
const SERIES = {
  Complete: "#10B981",
  Incomplete: "#2563EB",
};

// Role hues are assigned by fixed slot order, so a role keeps its colour no
// matter which projects are on screen. Reference categorical theme, validated
// on the adjacent pairlist: worst CVD ΔE 9.1, normal-vision 19.6. Three slots
// sit under 3:1 on white, so every segment ships a visible count label.
const ROLE_ORDER = [
  "Backend Dev",
  "AI Engineer",
  "QA",
  "UI/UX",
  "Product Manager",
];
const ROLE_COLORS = {
  "Backend Dev": "#2a78d6",
  "AI Engineer": "#eb6834",
  QA: "#1baf7a",
  "UI/UX": "#eda100",
  "Product Manager": "#e87ba4",
  Other: "#94a3b8",
};
const roleColor = (role) => ROLE_COLORS[role] || ROLE_COLORS.Other;
const roleRank = (role) => {
  const i = ROLE_ORDER.indexOf(role);
  return i === -1 ? ROLE_ORDER.length : i;
};

const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;

const longDate = (s) =>
  new Date(`${s}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const shortDate = (s) =>
  new Date(`${s}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });

export default function WeeklyReportView({
  from,
  to,
  data,
  error,
  onPrev,
  onNext,
  // How this view reads and writes owner comments. The signed-in page passes a
  // create function; the public link passes only a reader, so the composer
  // renders locked instead of posting into a route that would reject it.
  comments,
  // Reads the Q&A filed with a recording. Read-only on both pages: it is
  // written on the Weekly Presenter page.
  qa,
}) {
  // Which project's recordings the Weekly Presenter panel is showing. Lives
  // here so the header's "Back to overview" can clear it.
  const [recordingProject, setRecordingProject] = useState(null);
  // { dim: "project" | "member", key } — null means nothing is drilled into.
  const [selected, setSelected] = useState(null);
  // "tasks" | "videos" — reset on every new selection so a project without
  // videos never opens on an empty tab.
  const [panelTab, setPanelTab] = useState("tasks");

  const tasks = useMemo(() => data?.tasks || [], [data]);
  // Videos are the Weekly Presenter entries, and only those. The old
  // Projects.Videos JSON is deliberately ignored: while both were read, a
  // video deleted in the module kept showing from the stale copy.
  const projectVideos = useMemo(() => {
    const map = new Map();
    (data?.presentations || []).forEach((v) => {
      if (!map.has(v.project_id)) map.set(v.project_id, []);
      map.get(v.project_id).push(v);
    });
    return map;
  }, [data]);
  const shipped = useMemo(() => data?.shipped_items || [], [data]);

  const stats = useMemo(() => {
    const complete = tasks.filter(
      (t) => taskStatus(t.status) === "Complete",
    ).length;
    return {
      projects: new Set(tasks.map((t) => t.project_id ?? "none")).size,
      tasks: tasks.length,
      complete,
      incomplete: tasks.length - complete,
      pct: tasks.length ? Math.round((complete / tasks.length) * 1000) / 10 : 0,
      blocked: tasks.filter((t) => t.blocker).length,
      members: new Set(tasks.map((t) => t.assignee_id)).size,
    };
  }, [tasks]);

  const group = (dim) => {
    const map = new Map();
    tasks.forEach((t) => {
      const key = dim === "project" ? (t.project_id ?? "none") : t.assignee_id;
      if (!map.has(key)) {
        map.set(key, {
          key,
          label:
            dim === "project"
              ? t.project_name
              : t.assignee_name || "Unassigned",
          tag: dim === "project" ? t.project_code : t.assignee_role,
          color: dim === "project" ? t.project_color : t.assignee_color,
          tasks: [],
        });
      }
      map.get(key).tasks.push(t);
    });
    return [...map.values()]
      .map((g) => {
        const complete = g.tasks.filter(
          (t) => taskStatus(t.status) === "Complete",
        ).length;
        return {
          ...g,
          complete,
          incomplete: g.tasks.length - complete,
          blocked: g.tasks.filter((t) => t.blocker).length,
          total: g.tasks.length,
        };
      })
      .sort((a, b) => b.total - a.total);
  };

  const byProject = useMemo(() => {
    const rows = group("project");
    // Projects presented this week come first, most videos first — the ones
    // with something to watch are the ones management opens.
    return rows.sort((a, b) => {
      const va = projectVideos.get(Number(a.key))?.length || 0;
      const vb = projectVideos.get(Number(b.key))?.length || 0;
      return vb - va || b.total - a.total;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, projectVideos]);
  const byMember = useMemo(() => group("member"), [tasks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Who is needed on each project: distinct people, broken down by role.
  const staffing = useMemo(() => {
    const map = new Map();
    tasks.forEach((t) => {
      const key = t.project_id ?? "none";
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: t.project_name,
          tag: t.project_code,
          color: t.project_color,
          people: new Map(),
        });
      }
      const p = map.get(key);
      if (!p.people.has(t.assignee_id)) {
        p.people.set(t.assignee_id, {
          id: t.assignee_id,
          name: t.assignee_name || "Unassigned",
          role: t.assignee_role || "Other",
          color: t.assignee_color,
          tasks: 0,
        });
      }
      p.people.get(t.assignee_id).tasks += 1;
    });

    return [...map.values()]
      .map((p) => {
        const people = [...p.people.values()];
        const byRole = new Map();
        people.forEach((m) => {
          if (!byRole.has(m.role)) byRole.set(m.role, []);
          byRole.get(m.role).push(m.name);
        });
        return {
          ...p,
          people,
          total: people.length,
          roles: [...byRole.entries()]
            .map(([role, names]) => ({
              role,
              count: names.length,
              names: names.sort((a, b) => a.localeCompare(b)),
            }))
            .sort((a, b) => roleRank(a.role) - roleRank(b.role)),
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [tasks]);

  // The mirror of `staffing`: how many projects each person is spread across.
  const load = useMemo(() => {
    const map = new Map();
    tasks.forEach((t) => {
      if (!map.has(t.assignee_id)) {
        map.set(t.assignee_id, {
          key: t.assignee_id,
          label: t.assignee_name || "Unassigned",
          tag: t.assignee_role,
          color: t.assignee_color,
          projects: new Map(),
        });
      }
      const m = map.get(t.assignee_id);
      const pk = t.project_id ?? "none";
      if (!m.projects.has(pk)) {
        m.projects.set(pk, {
          key: pk,
          name: t.project_name,
          code: t.project_code,
          color: t.project_color,
          tasks: 0,
        });
      }
      m.projects.get(pk).tasks += 1;
    });

    return [...map.values()]
      .map((m) => {
        const projects = [...m.projects.values()].sort(
          (a, b) => b.tasks - a.tasks,
        );
        return {
          ...m,
          projects,
          total: projects.length,
          taskCount: projects.reduce((a, b) => a + b.tasks, 0),
        };
      })
      .sort((a, b) => b.total - a.total || b.taskCount - a.taskCount);
  }, [tasks]);

  // Videos belong to a project drill-down, not a member one.
  const drillVideos =
    selected?.dim === "project"
      ? projectVideos.get(Number(selected.key)) || []
      : [];

  const blockers = tasks.filter((t) => t.blocker);

  // A new selection always opens on Tasks, so a project without videos
  // never lands on an empty tab.
  useEffect(() => {
    setPanelTab("tasks");
  }, [selected]);

  const drill = useMemo(() => {
    if (!selected) return null;
    const rows = selected.dim === "project" ? byProject : byMember;
    return rows.find((r) => String(r.key) === String(selected.key)) || null;
  }, [selected, byProject, byMember]);

  // Drill-down reads backlog item first, then the tasks beneath it — the same
  // shape the board uses, so a reader can map a number back to a deliverable.
  const drillGroups = useMemo(() => {
    if (!drill) return [];
    const map = new Map();
    drill.tasks.forEach((t) => {
      if (!map.has(t.backlog_item_id)) {
        map.set(t.backlog_item_id, {
          id: t.backlog_item_id,
          wbRef: t.item_wb_ref,
          title: t.item_title,
          status: t.item_status,
          projectName: t.project_name,
          tasks: [],
        });
      }
      map.get(t.backlog_item_id).tasks.push(t);
    });
    return [...map.values()]
      .map((g) => ({
        ...g,
        done: g.tasks.filter((t) => taskStatus(t.status) === "Complete").length,
      }))
      .sort((a, b) => b.tasks.length - a.tasks.length);
  }, [drill]);

  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <div className="text-3xl mb-2">🔒</div>
        <h1 className="text-lg font-extrabold text-slate-900">
          Report unavailable
        </h1>
        <p className="text-sm text-slate-500 mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-100 text-blue-700 text-xs font-semibold uppercase tracking-wider mb-2">
            Engineering Portfolio Snapshot
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            IT Weekly Dashboard
          </h1>
          <p className="text-sm sm:text-base text-slate-500 mt-1">
            Management &amp; Operational Portfolio View
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Only meaningful once a project's recordings are filtered in — with
              nothing drilled into there is no overview to go back to. */}
          {recordingProject !== null && (
            <button
              type="button"
              onClick={() => setRecordingProject(null)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 print:hidden"
              data-testid="report-back-to-overview"
            >
              <span aria-hidden="true">←</span> Back to overview
            </button>
          )}
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous week"
              className="px-3 py-2.5 text-slate-500 hover:bg-slate-50 print:hidden"
              data-testid="report-prev"
            >
              ‹
            </button>
            <span
              className="px-3 py-2.5 text-sm font-semibold text-slate-800 whitespace-nowrap border-x border-slate-200"
              data-testid="report-week"
            >
              {shortDate(from)} – {longDate(to)}
            </span>
            <button
              type="button"
              onClick={onNext}
              aria-label="Next week"
              className="px-3 py-2.5 text-slate-500 hover:bg-slate-50 print:hidden"
              data-testid="report-next"
            >
              ›
            </button>
          </div>
        </div>
      </header>

      {!data ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-slate-400">
          Loading report…
        </div>
      ) : (
        <>
          {/* 1. Headline numbers */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            data-testid="report-kpis"
          >
            {[
              {
                label: "Total Projects",
                value: stats.projects,
                sub: `${stats.tasks} Total Tasks Tracked`,
                icon: "📁",
                tone: "bg-indigo-50 text-indigo-600",
                labelTone: "text-slate-500",
              },
              {
                label: "Completed",
                value: stats.complete,
                sub: `${stats.pct}% of tasks this week`,
                icon: "✓",
                tone: "bg-emerald-50 text-emerald-600",
                labelTone: "text-emerald-600",
              },
              {
                label: "In Progress",
                value: stats.incomplete,
                sub: `${stats.members} members active`,
                icon: "⏳",
                tone: "bg-amber-50 text-amber-600",
                labelTone: "text-amber-600",
              },
              {
                label: "Decisions / Risks",
                value: stats.blocked,
                sub: stats.blocked
                  ? "Blockers need attention"
                  : "No Open Issues Logged",
                icon: "🛡️",
                tone: stats.blocked
                  ? "bg-red-50 text-red-600"
                  : "bg-slate-50 text-slate-500",
                labelTone: stats.blocked ? "text-red-600" : "text-slate-500",
              },
            ].map((c) => (
              <div
                key={c.label}
                className="bg-white rounded-xl p-5 shadow-sm border border-slate-200/80 flex items-center justify-between"
              >
                <div>
                  <p
                    className={`text-xs font-semibold uppercase tracking-wider ${c.labelTone}`}
                  >
                    {c.label}
                  </p>
                  <p className="text-3xl font-extrabold text-slate-900 mt-2">
                    {c.value}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">{c.sub}</p>
                </div>
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-xl ${c.tone}`}
                >
                  {c.icon}
                </div>
              </div>
            ))}
          </div>

          {/* 1b. The week's recordings, and the notes left on them */}
          <WeeklyRecordings
            presentations={data.presentations || NO_PRESENTATIONS}
            from={from}
            to={to}
            comments={comments}
            qa={qa}
            projectFilter={recordingProject}
            onProjectFilter={setRecordingProject}
          />

          {/* 2+3. What needs a decision, and what landed — one row */}
          <div
            className={`grid grid-cols-1 gap-4 ${
              blockers.length > 0 && shipped.length > 0 ? "lg:grid-cols-2" : ""
            }`}
            data-testid="report-attention"
          >
            {/* 2. What needs a decision */}
            {blockers.length > 0 && (
              <section className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200/80 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                    🛡️
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Risks &amp; Blockers
                    </h2>
                    <p className="text-xs text-slate-500">
                      {blockers.length} item(s) need a decision
                    </p>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {blockers.map((t) => (
                    <div
                      key={t.id}
                      className="px-6 py-3 text-sm"
                      data-testid={`blocker-${t.id}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {t.project_code && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                            style={{
                              backgroundColor: t.project_color || "#64748B",
                            }}
                          >
                            {t.project_code}
                          </span>
                        )}
                        <span className="font-semibold text-slate-900">
                          {t.project_name}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {t.item_wb_ref}
                        </span>
                        <span className="text-slate-600">{t.item_title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 pl-0.5">
                        <span className="text-xs text-slate-500">
                          {t.assignee_name}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-xs text-slate-600">
                          {t.title}
                        </span>
                        <span className="text-xs text-red-600">
                          — {t.blocker}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. What landed */}
            {shipped.length > 0 && (
              <section
                className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden"
                data-testid="report-delivered"
              >
                <div className="px-6 py-4 border-b border-slate-200/80 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    🚀
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Delivered This Week
                    </h2>
                    <p className="text-xs text-slate-500">
                      {shipped.length} {shipped.length === 1 ? "item" : "items"}{" "}
                      completed
                    </p>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {shipped.map((i) => (
                    <div
                      key={i.id}
                      className="px-6 py-2.5 flex items-center gap-3 text-sm flex-wrap"
                      data-testid={`delivered-${i.id}`}
                    >
                      {i.project_code && (
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                          style={{
                            backgroundColor: i.project_color || "#64748B",
                          }}
                        >
                          {i.project_code}
                        </span>
                      )}
                      <span className="font-semibold text-slate-900">
                        {i.project_name}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs text-slate-400 font-mono">
                        {i.wb_ref}
                      </span>
                      <span className="flex-1 text-slate-700 min-w-[12rem]">
                        {i.title}
                      </span>
                      <span className="text-xs text-slate-500">
                        {i.actual_date}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* 4. Composition — the summary proper. Detail only on click. */}
          <section
            className="grid grid-cols-1 lg:grid-cols-2 gap-4"
            data-testid="report-charts"
          >
            <CompositionChart
              title="Tasks by Project"
              caption={`${byProject.length} projects · click a bar for the full task list`}
              rows={byProject}
              videos={projectVideos}
              dim="project"
              selected={selected}
              onSelect={setSelected}
              showSummary
            />
            {/* Right column: the picked project's task list. Team Composition
                by Project is kept in the file but not rendered — see StaffingChart. */}
            {drill ? (
              <section
                className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden flex flex-col max-h-[85vh] min-h-[32rem]"
                data-testid="report-drill"
              >
                <div className="px-6 py-4 border-b border-slate-200/80 flex items-center gap-3">
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-bold text-white"
                    style={{ backgroundColor: drill.color || "#64748B" }}
                  >
                    {(drill.tag || drill.label).slice(0, 3).toUpperCase()}
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {drill.label}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {drill.total} tasks · {drill.complete} completed ·{" "}
                      {drill.incomplete} in progress
                      {drill.blocked > 0 ? ` · ${drill.blocked} blocked` : ""}
                    </p>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {drillVideos.length > 0 && (
                      <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
                        {[
                          ["tasks", `Tasks ${drill.total}`],
                          ["videos", `Videos ${drillVideos.length}`],
                        ].map(([v, label]) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setPanelTab(v)}
                            className={`px-2.5 h-7 text-[11px] font-semibold ${
                              panelTab === v
                                ? "bg-slate-800 text-white"
                                : "bg-white text-slate-500"
                            }`}
                            data-testid={`drill-tab-${v}`}
                            aria-pressed={panelTab === v}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1 rounded-lg border border-slate-200"
                      data-testid="report-drill-close"
                    >
                      Close
                    </button>
                  </div>
                </div>
                {panelTab === "videos" && drillVideos.length > 0 ? (
                  <VideoPanel videos={drillVideos} />
                ) : (
                  <div className="divide-y divide-slate-200 overflow-y-auto">
                    {drillGroups.map((g) => (
                      <div key={g.id} data-testid={`drill-item-${g.id}`}>
                        {/* The backlog item this work sits under */}
                        <div className="px-6 py-2 bg-slate-50 flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            {g.wbRef}
                          </span>
                          <span className="text-sm font-semibold text-slate-900">
                            {g.title}
                          </span>
                          {selected.dim === "member" && g.projectName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-xs text-slate-500">
                                {g.projectName}
                              </span>
                            </>
                          )}
                          <span className="ml-auto text-[10px] font-mono uppercase tracking-widest text-slate-500">
                            {g.done}/{g.tasks.length} done · {g.status}
                          </span>
                        </div>

                        <table className="w-full text-sm">
                          <tbody className="divide-y divide-slate-100">
                            {g.tasks.map((t) => {
                              const done = taskStatus(t.status) === "Complete";
                              return (
                                <tr
                                  key={t.id}
                                  data-testid={`report-drill-task-${t.id}`}
                                >
                                  <td className="px-6 py-2.5 text-justify text-slate-700 align-top">
                                    {t.title}
                                    {t.blocker && (
                                      <span className="text-red-600 text-xs">
                                        {" "}
                                        — {t.blocker}
                                      </span>
                                    )}
                                    <div className="text-xs text-slate-400 mt-0.5">
                                      {t.assignee_name}
                                    </div>
                                  </td>
                                  <td className="px-6 py-2.5 w-px whitespace-nowrap text-right align-top">
                                    <span
                                      className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                        done
                                          ? "bg-emerald-50 text-emerald-700"
                                          : "bg-blue-50 text-blue-700"
                                      }`}
                                    >
                                      {done ? "Completed" : "In Progress"}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : (
              <section
                className="bg-white rounded-2xl shadow-sm border border-slate-200/80 flex items-center justify-center p-10 text-center"
                data-testid="report-drill-empty"
              >
                <div>
                  <div className="text-2xl mb-2">📋</div>
                  <p className="text-sm font-semibold text-slate-700">
                    No project selected
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-[18rem]">
                    Click a bar on the left to list that project&rsquo;s backlog
                    items and the tasks under them.
                  </p>
                </div>
              </section>
            )}
          </section>

          <footer className="text-center text-xs text-slate-400 pb-4">
            Nexora Devops · generated {longDate(iso(new Date()))}
          </footer>
        </>
      )}
    </div>
  );
}

/**
 * Horizontal stacked bars: one row per project or member, split complete vs
 * incomplete. Horizontal because the category labels are names, not dates.
 * Each row is a button — clicking drills into its tasks.
 */
/**
 * The project's videos: one playing in the middle, the rest listed underneath.
 *
 * Autoplay is requested, but browsers only honour it without a user gesture
 * when the player is muted — so the first video loads muted and anything the
 * viewer picks afterwards plays with sound, their click being the gesture.
 */
/**
 * Descriptions run to a dozen lines of release notes, which pushed the player
 * off screen. Three lines by default, expandable — and the toggle only appears
 * when there is actually more to read.
 */
function VideoDescription({ text, videoId }) {
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const ref = useRef(null);

  // A new video starts collapsed again.
  useEffect(() => setOpen(false), [videoId]);

  useLayoutEffect(() => {
    const el = ref.current;
    // Only measurable while clamped; expanded, scrollHeight equals clientHeight.
    if (!el || open) return;
    setClipped(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);

  if (!text) return null;

  return (
    <div className="mt-2">
      <p
        ref={ref}
        className="text-sm text-slate-600 whitespace-pre-line"
        style={
          open
            ? undefined
            : {
                display: "-webkit-box",
                WebkitBoxOrient: "vertical",
                WebkitLineClamp: 3,
                overflow: "hidden",
              }
        }
        data-testid="video-description"
      >
        {text}
      </p>
      {(clipped || open) && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-1 text-xs font-semibold text-[#0033CC] hover:underline"
          data-testid="video-description-toggle"
          aria-expanded={open}
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

function VideoPanel({ videos }) {
  const [current, setCurrent] = useState(0);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    setCurrent(0);
    setTouched(false);
  }, [videos]);

  if (!videos || videos.length === 0) {
    return (
      <div className="p-10 text-center text-sm text-slate-400">
        No videos for this project yet.
      </div>
    );
  }

  const video = videos[Math.min(current, videos.length - 1)];
  const params = new URLSearchParams({
    autoplay: "1",
    mute: touched ? "0" : "1",
    rel: "0",
    modestbranding: "1",
  });

  return (
    <div className="flex flex-col min-h-0 flex-1" data-testid="video-panel">
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Who is presenting and what they are showing, read before it plays */}
        <div
          className="px-6 pt-4 pb-3 border-b border-slate-200/80"
          data-testid="video-caption"
        >
          <div className="flex items-start gap-3">
            {video.presenter_name && (
              <span
                className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-[10px] font-bold text-white font-mono bg-slate-700"
                title={video.presenter_name}
              >
                {video.presenter_name.slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">
                {video.title || "Untitled video"}
              </div>
              <div className="text-xs text-slate-500">
                {video.presenter_name ? (
                  <>
                    Presented by{" "}
                    <span className="font-semibold text-slate-700">
                      {video.presenter_name}
                    </span>
                  </>
                ) : (
                  "No presenter recorded"
                )}
                {video.week_start ? ` · week of ${video.week_start}` : ""}
              </div>
            </div>
          </div>
          <VideoDescription text={video.description} videoId={video.video_id} />
        </div>

        <div className="bg-slate-900 shrink-0">
          <div className="relative w-full" style={{ paddingTop: "56.25%" }}>
            <iframe
              key={`${video.video_id}-${touched}`}
              src={`https://www.youtube-nocookie.com/embed/${video.video_id}?${params}`}
              title={video.title || "Project video"}
              className="absolute inset-0 w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              frameBorder="0"
              data-testid="video-frame"
            />
          </div>
        </div>

        <div className="px-6 py-2.5 border-b border-slate-200/80 shrink-0">
          <a
            href={video.url}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-slate-400 hover:text-blue-600 break-all"
          >
            {video.url}
          </a>
        </div>
      </div>

      {videos.length > 1 && (
        <div
          className="flex flex-col shrink-0 max-h-[32%] border-t border-slate-200"
          data-testid="video-playlist"
        >
          <div className="px-6 py-2 bg-slate-50 border-b border-slate-200/80 text-[10px] font-mono uppercase tracking-widest text-slate-500 shrink-0">
            Playlist · {videos.length} videos
          </div>
          <div className="divide-y divide-slate-100 overflow-y-auto min-h-0">
            {videos.map((v, i) => (
              <button
                key={v.video_id}
                type="button"
                onClick={() => {
                  setCurrent(i);
                  setTouched(true); // their click is the gesture that allows sound
                }}
                className={`w-full text-left px-6 py-2.5 flex items-center gap-3 hover:bg-slate-50 ${
                  i === current ? "bg-slate-50" : ""
                }`}
                data-testid={`video-pick-${v.video_id}`}
              >
                <img
                  src={`https://i.ytimg.com/vi/${v.video_id}/default.jpg`}
                  alt=""
                  className="w-16 h-9 object-cover rounded-sm bg-slate-200 shrink-0"
                  loading="lazy"
                />
                <span className="min-w-0">
                  <span className="block text-sm text-slate-800 truncate">
                    {v.title || "Untitled video"}
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    {v.presenter_name || v.video_id}
                  </span>
                </span>
                {i === current && (
                  <span className="ml-auto text-[10px] font-mono uppercase tracking-widest text-blue-600">
                    playing
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Says at a glance that a project has recordings, and who presented them, so
 * management can see which bars are worth opening before clicking any of them.
 */
function VideoBadge({ videos }) {
  if (!videos?.length) return null;

  const presenters = [
    ...new Set(videos.map((v) => v.presenter_name).filter(Boolean)),
  ];
  const who =
    presenters.length === 0
      ? null
      : presenters.length === 1
        ? presenters[0]
        : `${presenters[0]} +${presenters.length - 1}`;

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#0033CC] text-white text-[11px] font-bold shadow-sm shrink-0"
      data-testid="chart-video-badge"
      title={
        presenters.length
          ? `${videos.length} video(s) · ${presenters.join(", ")}`
          : `${videos.length} video(s)`
      }
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M1 1 L9 5 L1 9 Z" fill="currentColor" />
      </svg>
      {videos.length}
      {who && (
        <span className="font-semibold truncate max-w-[8rem] text-white/90">
          {who}
        </span>
      )}
    </span>
  );
}

function CompositionChart({
  title,
  caption,
  rows,
  videos,
  dim,
  selected,
  onSelect,
  showSummary,
}) {
  const max = Math.max(1, ...rows.map((r) => r.total));

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200/80 flex items-center gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">{caption}</p>
        </div>
        {/* Legend: two series, so identity is never colour-alone. */}
        <div className="ml-auto flex items-center gap-3">
          {Object.entries(SERIES).map(([name, color]) => (
            <span
              key={name}
              className="flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span
                className="w-2.5 h-2.5 rounded-sm"
                style={{ backgroundColor: color }}
              />
              {name}
            </span>
          ))}
        </div>
      </div>

      <div className="p-4 space-y-1">
        {rows.map((r) => {
          const isSelected =
            selected &&
            selected.dim === dim &&
            String(selected.key) === String(r.key);
          return (
            <button
              key={r.key}
              type="button"
              onClick={() => onSelect(isSelected ? null : { dim, key: r.key })}
              className={`w-full text-left px-2 py-1.5 rounded-lg transition-colors ${
                isSelected ? "bg-slate-100" : "hover:bg-slate-50"
              }`}
              data-testid={`chart-${dim}-${r.key}`}
              aria-pressed={isSelected}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-800 truncate max-w-[60%]">
                  {r.label}
                </span>
                {r.tag && (
                  <span className="text-[10px] text-slate-400 truncate">
                    {r.tag}
                  </span>
                )}
                {r.blocked > 0 && (
                  <span
                    className="text-[10px] text-red-600"
                    title={`${r.blocked} blocked`}
                  >
                    ⚠ {r.blocked}
                  </span>
                )}
                <span className="ml-auto flex items-center gap-2">
                  <VideoBadge videos={videos?.get(Number(r.key))} />
                  {/* Direct label — the total, not a number on every segment. */}
                  <span className="text-xs font-bold text-slate-700 tabular-nums text-right min-w-[1.5rem]">
                    {r.total}
                  </span>
                </span>
              </div>

              <div
                className="flex items-stretch h-3"
                style={{ width: `${(r.total / max) * 100}%` }}
              >
                {r.complete > 0 && (
                  <div
                    className="h-full"
                    style={{
                      backgroundColor: SERIES.Complete,
                      width: `${(r.complete / r.total) * 100}%`,
                      borderRadius: r.incomplete === 0 ? "3px" : "3px 0 0 3px",
                      // 2px surface gap between stacked segments
                      marginRight: r.incomplete > 0 ? 2 : 0,
                    }}
                    title={`${r.label}: ${r.complete} complete`}
                  />
                )}
                {r.incomplete > 0 && (
                  <div
                    className="h-full"
                    style={{
                      backgroundColor: SERIES.Incomplete,
                      width: `${(r.incomplete / r.total) * 100}%`,
                      borderRadius: r.complete === 0 ? "3px" : "0 3px 3px 0",
                    }}
                    title={`${r.label}: ${r.incomplete} in progress`}
                  />
                )}
              </div>

              {showSummary && <WeekNarrative row={r} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A one-glance answer to "what actually moved here this week", written at
 * backlog-item level rather than task level — item titles are the feature names
 * management recognises ("Nexora MESIN Phase 1"), where task titles are the
 * granular chores underneath. Clamped to two lines; the task list is one click
 * away.
 */
function WeekNarrative({ row }) {
  const clamp = {
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
  };

  // Distinct backlog items this project touched during the week.
  const items = new Map();
  row.tasks.forEach((t) => {
    if (!items.has(t.backlog_item_id)) {
      items.set(t.backlog_item_id, {
        title: (t.item_title || "").trim(),
        status: t.item_status,
        done: 0,
        total: 0,
      });
    }
    const it = items.get(t.backlog_item_id);
    it.total += 1;
    if (taskStatus(t.status) === "Complete") it.done += 1;
  });

  const all = [...items.values()];
  // "Delivered" is the item's own status; an item can be finished even while a
  // late task is still being tidied up.
  const delivered = all.filter((i) => i.status === "Done");
  const inFlight = all.filter((i) => i.status !== "Done");

  const list = (arr, n, withProgress) =>
    arr
      .slice(0, n)
      .map((i) =>
        withProgress ? `${i.title} (${i.done}/${i.total})` : i.title,
      )
      .join(" · ") + (arr.length > n ? ` +${arr.length - n} more` : "");

  if (all.length === 0) return null;

  return (
    <p className="text-[11px] leading-snug text-slate-500 mt-1.5" style={clamp}>
      {delivered.length > 0 && (
        <>
          <span className="font-semibold text-emerald-700">Delivered:</span>{" "}
          {list(delivered, 2, false)}
        </>
      )}
      {delivered.length > 0 && inFlight.length > 0 && (
        <span className="text-slate-300"> — </span>
      )}
      {inFlight.length > 0 && (
        <>
          <span className="font-semibold text-blue-700">In flight:</span>{" "}
          {list(inFlight, 3, true)}
        </>
      )}
    </p>
  );
}

/**
 * Engagement seen from either side:
 *   · by project — how many people a project is drawing on, split by role
 *   · by member  — how many projects a person is spread across, split by project
 *
 * Same underlying data, two points of view, so "does this project have enough
 * people" and "is this person spread too thin" are both one glance. Every
 * segment is also named in the line below it, because three role hues sit under
 * 3:1 on white and colour must never be the only channel.
 */
// Not rendered at the moment: the right-hand column shows the selected
// project's task list instead. Kept intact so the view can be restored by
// dropping <StaffingChart byProject={staffing} byMember={load} ... /> back in.
// eslint-disable-next-line no-unused-vars
function StaffingChart({ byProject, byMember, selected, onSelect }) {
  const [view, setView] = useState("project");
  const rows = view === "project" ? byProject : byMember;
  const max = Math.max(1, ...rows.map((r) => r.total));

  const rolesPresent = [
    ...new Set(byProject.flatMap((r) => r.roles.map((x) => x.role))),
  ].sort((a, b) => roleRank(a) - roleRank(b));

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200/80 space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {view === "project"
                ? "Team Composition by Project"
                : "Project Load by Member"}
            </h2>
            <p className="text-xs text-slate-500">
              {view === "project"
                ? "people engaged per project · click a bar for the task list"
                : "projects each member handles · click a bar for the task list"}
            </p>
          </div>
          <div className="ml-auto inline-flex rounded-lg border border-slate-200 overflow-hidden">
            {[
              ["project", "By project"],
              ["member", "By member"],
            ].map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`px-2.5 h-7 text-[11px] font-semibold ${
                  view === v
                    ? "bg-slate-800 text-white"
                    : "bg-white text-slate-500"
                }`}
                data-testid={`staffing-view-${v}`}
                aria-pressed={view === v}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {view === "project" && (
          <div className="flex items-center gap-2.5 flex-wrap">
            {rolesPresent.map((role) => (
              <span
                key={role}
                className="flex items-center gap-1.5 text-xs text-slate-600"
              >
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: roleColor(role) }}
                />
                {role}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="p-4 space-y-1">
        {rows.map((r) => {
          const dim = view === "project" ? "project" : "member";
          const isSelected =
            selected &&
            selected.dim === dim &&
            String(selected.key) === String(r.key);

          // Project view stacks roles; member view stacks the projects themselves.
          const segments =
            view === "project"
              ? r.roles.map((x) => ({
                  id: x.role,
                  size: x.count,
                  color: roleColor(x.role),
                  title: `${x.count} × ${x.role}`,
                }))
              : r.projects.map((x) => ({
                  id: x.key,
                  size: 1,
                  color: x.color || "#94a3b8",
                  title: `${x.name}: ${x.tasks} tasks`,
                }));

          return (
            <button
              key={r.key}
              type="button"
              onClick={() => onSelect(isSelected ? null : { dim, key: r.key })}
              className={`w-full text-left px-2 py-1.5 rounded-lg transition-colors ${
                isSelected ? "bg-slate-100" : "hover:bg-slate-50"
              }`}
              data-testid={`chart-staffing-${dim}-${r.key}`}
              aria-pressed={isSelected}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-800 truncate max-w-[55%]">
                  {r.label}
                </span>
                {r.tag && (
                  <span className="text-[10px] text-slate-400">{r.tag}</span>
                )}
                <span className="ml-auto text-xs font-bold text-slate-700 tabular-nums">
                  {view === "project"
                    ? `${r.total} ${r.total === 1 ? "person" : "people"}`
                    : `${r.total} ${r.total === 1 ? "project" : "projects"}`}
                </span>
              </div>

              <div
                className="flex items-stretch h-3"
                style={{ width: `${(r.total / max) * 100}%` }}
              >
                {segments.map((seg, i) => (
                  <div
                    key={seg.id}
                    className="h-full"
                    style={{
                      backgroundColor: seg.color,
                      width: `${(seg.size / r.total) * 100}%`,
                      borderRadius:
                        segments.length === 1
                          ? "3px"
                          : i === 0
                            ? "3px 0 0 3px"
                            : i === segments.length - 1
                              ? "0 3px 3px 0"
                              : 0,
                      marginRight: i < segments.length - 1 ? 2 : 0,
                    }}
                    title={seg.title}
                  />
                ))}
              </div>

              <p
                className="text-[11px] leading-snug text-slate-500 mt-1.5"
                style={{
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {view === "project"
                  ? r.roles.map((x, i) => (
                      <span key={x.role}>
                        {i > 0 && <span className="text-slate-300"> · </span>}
                        <span className="font-semibold text-slate-600">
                          {x.count}
                        </span>{" "}
                        <span style={{ color: roleColor(x.role) }}>
                          {x.role}
                        </span>{" "}
                        <span className="text-slate-400">
                          ({x.names.join(", ")})
                        </span>
                      </span>
                    ))
                  : r.projects.map((x, i) => (
                      <span key={x.key}>
                        {i > 0 && <span className="text-slate-300"> · </span>}
                        <span
                          style={{ color: x.color || "#64748B" }}
                          className="font-semibold"
                        >
                          {x.name}
                        </span>{" "}
                        <span className="text-slate-400">
                          ({x.tasks} tasks)
                        </span>
                      </span>
                    ))}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
