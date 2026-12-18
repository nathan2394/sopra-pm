import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowClockwise,
  DownloadSimple,
  FolderSimple,
  Lightbulb,
  Sparkle,
  Star,
  Users,
} from "@phosphor-icons/react";
import {
  fetchIdeaPeriods,
  fetchIdeaStats,
  fetchIdeas,
  fetchIdeaSummary,
  requestIdeaSummary,
} from "@/lib/api";
import { isAdminRole } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import KpiCell from "@/components/KpiCell";
import TablePager, { usePagination } from "@/components/TablePager";
import { dateOf } from "@/components/qa/ProjectSummaryDialog";

const ALL = "all";

const errorText = (e, fallback) => e?.response?.data?.detail || fallback;

// Backend mengirim waktu UTC tanpa zona; tandai Z supaya tidak dibaca sebagai WIB.
const asDate = (iso) => {
  if (!iso) return null;
  const date = new Date(/[Zz]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

// "2026-11" -> "Nov 2026"
const monthLabel = (period) => {
  const date = new Date(`${period}-01T00:00:00`);
  if (Number.isNaN(date.getTime())) return period;
  return `${date.toLocaleDateString("en-US", { month: "short" })} ${date.getFullYear()}`;
};

const percent = (part, total) =>
  total ? Math.round((part / total) * 1000) / 10 : 0;

const impactTone = (rating) =>
  rating >= 8
    ? "bg-emerald-50 text-emerald-700"
    : rating >= 5
      ? "bg-amber-50 text-amber-700"
      : "bg-slate-100 text-slate-600";

function Bar({ value, total, className = "bg-blue-500" }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className={`h-full rounded-full ${className}`}
        style={{ width: `${percent(value, total)}%` }}
      />
    </div>
  );
}

function SummarySection({ summary, requesting, onRequest }) {
  const status = summary?.status || "None";
  const waiting = status === "Requested" && !summary.timed_out;
  const busy = requesting || waiting;
  const noIdeas = !summary?.current_idea_count;
  const stale =
    status === "Done" &&
    summary.current_idea_count > (summary.idea_count_at_generation ?? 0);
  const failed =
    status === "Failed" || (status === "Requested" && summary.timed_out);

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-4"
      data-testid="ideas-summary"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkle size={16} className="text-violet-600" />
          <h3 className="text-sm font-semibold text-slate-900">Summary</h3>
          {status === "Done" && (
            <span className="text-xs text-slate-500">
              Made {dateOf(asDate(summary.completed_at))} from{" "}
              {summary.idea_count_at_generation} ideas
            </span>
          )}
          {waiting && (
            <span className="text-xs text-amber-600">Being generated…</span>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onRequest}
          disabled={busy || noIdeas}
          data-testid="ideas-summary-request"
        >
          <ArrowClockwise size={14} />
          {status === "Done"
            ? "Regenerate"
            : failed
              ? "Try again"
              : "Generate summary"}
        </Button>
      </div>

      {noIdeas && (
        <p className="mt-3 text-sm text-slate-500">No ideas this month yet.</p>
      )}

      {failed && (
        <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {status === "Failed"
            ? "The summary could not be generated."
            : "No reply from the AI team yet."}{" "}
          You can try again.
        </p>
      )}

      {stale && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Made from {summary.idea_count_at_generation} ideas, now there are{" "}
          {summary.current_idea_count}. Regenerate to include the new ones.
        </p>
      )}

      {status === "None" && !noIdeas && (
        <p className="mt-3 text-sm text-slate-500">
          No summary for this month yet.
        </p>
      )}

      {status === "Done" && (
        <div className="mt-3 space-y-4">
          <div>
            <h4 className="text-xs font-semibold uppercase text-slate-500">
              Overview
            </h4>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-800">
              {summary.summary}
            </p>
          </div>
          {summary.impact_highlight && (
            <div>
              <h4 className="text-xs font-semibold uppercase text-slate-500">
                Highest impact
              </h4>
              <p className="mt-1 whitespace-pre-line text-sm text-slate-800">
                {summary.impact_highlight}
              </p>
            </div>
          )}
          {summary.themes.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase text-slate-500">
                Themes
              </h4>
              <ul className="mt-2 space-y-3">
                {summary.themes.map((t) => (
                  <li key={t.name} className="rounded-lg bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {t.name}
                      </span>
                      <span className="text-xs tabular-nums text-slate-500">
                        {t.idea_count} idea{t.idea_count === 1 ? "" : "s"} · avg{" "}
                        {t.avg_impact ?? "–"}/10
                      </span>
                    </div>
                    {t.description && (
                      <p className="mt-1 text-sm text-slate-600">
                        {t.description}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-slate-500">
                      {t.projects
                        .map((p) => `${p.project_name} (${p.idea_count})`)
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function Ideas() {
  const { user } = useAuth();
  const allowed = isAdminRole(user?.role);
  const [periods, setPeriods] = useState([]);
  const [period, setPeriod] = useState("");
  const [stats, setStats] = useState(null);
  const [ideas, setIdeas] = useState([]);
  const [summary, setSummary] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const [projectFilter, setProjectFilter] = useState(ALL);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!allowed) return;
    fetchIdeaPeriods()
      .then((rows) => {
        setPeriods(rows);
        if (rows.length) setPeriod(rows[0].period);
        else setLoading(false);
      })
      .catch((e) => {
        setError(errorText(e, "Couldn't load ideas."));
        setLoading(false);
      });
  }, [allowed]);

  useEffect(() => {
    if (!period) return;
    setLoading(true);
    setProjectFilter(ALL);
    Promise.all([
      fetchIdeaStats(period),
      fetchIdeas(period),
      fetchIdeaSummary(period),
    ])
      .then(([s, list, sum]) => {
        setStats(s);
        setIdeas(list);
        setSummary(sum);
        setError("");
      })
      .catch((e) => setError(errorText(e, "Couldn't load ideas.")))
      .finally(() => setLoading(false));
  }, [period]);

  // Selama rangkuman dibuat, periksa status tiap beberapa detik.
  useEffect(() => {
    if (summary?.status !== "Requested" || summary.timed_out) return undefined;
    const timer = setInterval(() => {
      fetchIdeaSummary(period)
        .then(setSummary)
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [summary?.status, summary?.timed_out, period]);

  const requestSummary = async () => {
    if (
      summary?.status === "Done" &&
      !window.confirm("Replace the existing summary for this month?")
    )
      return;
    setRequesting(true);
    try {
      setSummary(await requestIdeaSummary(period));
    } catch (e) {
      toast.error(errorText(e, "Couldn't request the summary."));
    } finally {
      setRequesting(false);
    }
  };

  const rows = useMemo(
    () =>
      projectFilter === ALL
        ? ideas
        : ideas.filter((i) => String(i.project_id) === projectFilter),
    [ideas, projectFilter],
  );
  const pager = usePagination(rows, `${period}|${projectFilter}`);

  if (!allowed) return <Navigate to="/" replace />;

  const exportCsv = () => {
    const cell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const columns = ["Project", "Idea", "Impact", "Reporter", "Date"];
    const lines = rows.map((i) =>
      [
        i.project_name,
        i.idea,
        i.impact_rating,
        i.reporter_name,
        dateOf(asDate(i.created_at)) || "",
      ]
        .map(cell)
        .join(","),
    );
    const csv = [columns.map(cell).join(","), ...lines].join("\r\n");
    const url = URL.createObjectURL(
      new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `ideas-${period}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5" data-testid="ideas-page">
      <section className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold leading-8 text-slate-900">
            Ideas
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Monthly ideas from external reporters, with the business impact they
            rated.
          </p>
        </div>
        <div className="flex gap-2">
          {periods.length > 0 && (
            <div className="w-[170px]">
              <Select value={period} onValueChange={setPeriod}>
                <SelectTrigger className="bg-white" data-testid="ideas-period">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((p) => (
                    <SelectItem key={p.period} value={p.period}>
                      {monthLabel(p.period)} ({p.idea_count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button
            variant="outline"
            onClick={exportCsv}
            disabled={!rows.length}
            data-testid="ideas-export"
          >
            <DownloadSimple size={16} />
            Export
          </Button>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {error}
        </div>
      )}

      {!loading && !error && periods.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No ideas yet. They appear here once reporters send them from the bot.
        </div>
      )}

      {stats && (
        <>
          <section
            className="grid grid-cols-2 gap-y-4 lg:grid-cols-4 lg:divide-x lg:divide-slate-200"
            data-testid="ideas-kpi-strip"
          >
            <KpiCell
              label="Total ideas"
              className="pl-0"
              icon={<Lightbulb size={16} />}
              iconClass="bg-amber-50 text-amber-600"
              value={stats.total_ideas}
              hint={monthLabel(stats.period)}
            />
            <KpiCell
              label="Projects"
              icon={<FolderSimple size={16} />}
              iconClass="bg-blue-50 text-blue-600"
              value={stats.project_count}
              suffix={`/ ${stats.total_projects}`}
              hint="Received ideas this month"
            />
            <KpiCell
              label="Contributors"
              className="pl-0 lg:pl-5"
              icon={<Users size={16} />}
              iconClass="bg-sky-50 text-sky-600"
              value={stats.reporter_count}
              hint="Different reporters"
            />
            <KpiCell
              label="Avg impact"
              icon={<Star size={16} />}
              iconClass="bg-emerald-50 text-emerald-600"
              value={stats.avg_impact ?? "–"}
              suffix="/ 10"
              hint={`${stats.high_count} high impact`}
            />
          </section>

          <SummarySection
            summary={summary}
            requesting={requesting}
            onRequest={requestSummary}
          />

          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Ideas per project
              </h3>
              <ul className="mt-3 space-y-3">
                {stats.projects.map((p) => (
                  <li key={p.project_id}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate text-slate-700">
                        {p.project_name}
                      </span>
                      <span className="shrink-0 tabular-nums text-slate-500">
                        {p.idea_count} ({percent(p.idea_count, stats.total_ideas)}
                        %) · avg {p.avg_impact}/10 · max {p.max_impact}/10
                      </span>
                    </div>
                    <div className="mt-1">
                      <Bar value={p.idea_count} total={stats.total_ideas} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Business impact
              </h3>
              <ul className="mt-3 space-y-3">
                {[
                  ["High (8–10)", stats.high_count, "bg-emerald-500"],
                  ["Medium (5–7)", stats.medium_count, "bg-amber-500"],
                  ["Low (1–4)", stats.low_count, "bg-slate-400"],
                ].map(([label, count, color]) => (
                  <li key={label}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-700">{label}</span>
                      <span className="tabular-nums text-slate-500">
                        {count} idea{count === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="mt-1">
                      <Bar
                        value={count}
                        total={stats.total_ideas}
                        className={color}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                All ideas
              </h3>
              <div className="w-[220px]">
                <Select value={projectFilter} onValueChange={setProjectFilter}>
                  <SelectTrigger className="bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Project: All</SelectItem>
                    {stats.projects.map((p) => (
                      <SelectItem key={p.project_id} value={String(p.project_id)}>
                        {p.project_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[44rem] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/60 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Project</th>
                      <th className="px-4 py-3 font-semibold">Idea</th>
                      <th className="px-4 py-3 text-right font-semibold">
                        Impact
                      </th>
                      <th className="px-4 py-3 font-semibold">Reporter</th>
                      <th className="px-4 py-3 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pager.pageRows.map((i) => (
                      <tr
                        key={i.id}
                        className="border-b border-slate-100 last:border-0"
                        data-testid={`idea-row-${i.id}`}
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                          {i.project_name}
                        </td>
                        <td className="px-4 py-3 text-slate-900">{i.idea}</td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${impactTone(i.impact_rating)}`}
                          >
                            {i.impact_rating}/10
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          {i.reporter_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                          {dateOf(asDate(i.created_at))}
                        </td>
                      </tr>
                    ))}
                    {!rows.length && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-slate-400"
                        >
                          No ideas match this filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <TablePager {...pager} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
