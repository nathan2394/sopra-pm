import { useMemo } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { CalendarDays, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { QA_KATEGORI_LABEL as KATEGORI_LABEL } from "@/lib/constants";
import {
  buildTimeline,
  nilaiAkhirTone,
  statusOf,
  turnCounts,
} from "@/lib/qaScore";

const KATEGORI_ORDER = [
  "Fatal",
  "Mayor",
  "Minor",
  "Kosmetik",
  "Usulan",
  "Data",
];
const KATEGORI_COLOR = {
  Kosmetik: "#94a3b8",
  Minor: "#3b82f6",
  Mayor: "#f59e0b",
  Fatal: "#ef4444",
  Usulan: "#a78bfa",
  Data: "#14b8a6",
};
const TURNS = [
  ["dev", "Waiting for Dev"],
  ["dev-working", "Dev in progress"],
  ["retest", "Waiting for QA retest"],
  ["reopened", "Reopened"],
];
const TONE_DOT = {
  blue: "bg-blue-500",
  green: "bg-emerald-500",
  orange: "bg-amber-500",
  red: "bg-red-500",
};
const AVATAR_COLORS = [
  "bg-orange-600",
  "bg-rose-600",
  "bg-teal-700",
  "bg-blue-700",
  "bg-slate-700",
  "bg-green-700",
];
const HISTORY_LIMIT = 10;

const pad = (value) => String(value).padStart(2, "0");
const stampOf = (date) =>
  `${pad(date.getDate())} / ${date.toLocaleDateString("en-US", {
    month: "short",
  })} / ${date.getFullYear()} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}`;

/** "2026-12-10" -> "10 Dec 2026"; teks asli bila tidak bisa dibaca. */
export const dateOf = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${pad(date.getDate())} ${date.toLocaleDateString("en-US", {
    month: "short",
  })} ${date.getFullYear()}`;
};

const initialsOf = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 1)
    .map((part) => part[0].toUpperCase())
    .join("") || "?";

function Avatar({ person, size = "h-9 w-9 text-sm", className = "" }) {
  return (
    <span
      title={`${person.name}${person.role ? ` · ${person.role}` : ""}`}
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${size} ${
        AVATAR_COLORS[person.id % AVATAR_COLORS.length]
      } ${className}`}
    >
      {initialsOf(person.name)}
    </span>
  );
}

/** Avatar bertumpuk; nama dan role muncul di tooltip bawaan browser. */
export function PersonStack({ people, max = 4 }) {
  if (!people.length) return <span className="text-slate-300">—</span>;
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <div className="flex items-center">
      {shown.map((person) => (
        <Avatar
          key={person.id}
          person={person}
          size="h-6 w-6 text-[9px]"
          className="-ml-1.5 border-2 border-white first:ml-0"
        />
      ))}
      {rest > 0 && (
        <span
          title={people
            .slice(max)
            .map((person) => person.name)
            .join(", ")}
          className="-ml-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[9px] font-semibold text-slate-600"
        >
          +{rest}
        </span>
      )}
    </div>
  );
}

/** Pil abu-abu bergaris tipis, dipakai untuk semua keterangan kecil. */
function Pill({ children, className = "" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 ${className}`}
    >
      {children}
    </span>
  );
}

function Eyebrow({ children }) {
  return (
    <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500">
      {children}
    </div>
  );
}

/** Satu baris label di kiri dan nilai di kanan. */
function Row({ label, value, dot }) {
  return (
    <div className="flex items-center gap-3 py-2.5 text-sm">
      {dot !== undefined && (
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: dot }}
        />
      )}
      <span className="flex-1 text-slate-800">{label}</span>
      <span className="tabular-nums text-slate-900">{value}</span>
    </div>
  );
}

/**
 * Popup ringkasan satu proyek. `row` adalah satu entri projectSummaries
 * (project, testing, sum, allSum, prodOpen); `findings` hanya temuan proyek itu.
 */
export default function ProjectSummaryDialog({
  row,
  findings,
  pic,
  assignees,
  onClose,
  onOpenLog,
}) {
  const pie = useMemo(
    () =>
      row
        ? KATEGORI_ORDER.filter((k) => row.allSum.byKategori[k]).map((k) => ({
            key: k,
            name: KATEGORI_LABEL[k],
            value: row.allSum.byKategori[k],
          }))
        : [],
    [row],
  );

  // Gabungan riwayat semua temuan proyek, terbaru dulu.
  const history = useMemo(
    () =>
      findings
        .flatMap((finding) =>
          buildTimeline(finding).map((event) => ({
            ...event,
            bugRef: finding.bug_ref,
          })),
        )
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, HISTORY_LIMIT),
    [findings],
  );

  // Temuan yang masih open (sama dengan yang dihitung di pie dan skor).
  const openFindings = useMemo(
    () => findings.filter((finding) => statusOf(finding).key !== "closed"),
    [findings],
  );
  const turns = useMemo(() => turnCounts(openFindings), [openFindings]);

  const project = row?.project;
  const sit = row?.sit;
  const testing = row?.testing;
  const totalOpen = row ? row.allSum.open : 0;
  const score = row?.allSum.score ?? null;
  const closedPct = row?.allSum.total
    ? Math.round((row.allSum.closed / row.allSum.total) * 100)
    : 0;
  const memberCount = new Set(
    [pic?.id, ...assignees.map((person) => person.id)].filter(
      (id) => id !== undefined && id !== null,
    ),
  ).size;

  return (
    <Dialog open={Boolean(row)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90vh] w-[95vw] max-w-6xl gap-0 overflow-y-auto rounded-2xl bg-white p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:max-w-6xl sm:rounded-2xl [&>button:last-child]:right-6 [&>button:last-child]:top-6 [&>button:last-child]:flex [&>button:last-child]:h-10 [&>button:last-child]:w-10 [&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:rounded-full [&>button:last-child]:border [&>button:last-child]:border-slate-200 [&>button:last-child]:opacity-100 [&>button:last-child]:shadow-sm"
        data-testid="qa-project-summary"
      >
        {row && (
          <>
            {/* Header */}
            <DialogHeader className="flex-row items-center gap-4 space-y-0 border-b border-slate-200 px-6 py-5 pr-20 text-left">
              <span
                className="flex h-12 min-w-12 shrink-0 items-center justify-center rounded-xl px-2 text-sm font-bold text-white"
                style={{ backgroundColor: project.color || "#2563EB" }}
              >
                {project.code || project.name.slice(0, 3).toUpperCase()}
              </span>
              <div className="min-w-0">
                <DialogTitle className="truncate text-xl font-semibold text-slate-900">
                  {project.name}
                </DialogTitle>
                <DialogDescription asChild>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-slate-500">
                    <span>Project Details &amp; Findings Summary</span>
                    <Pill>
                      {project.code ? `#${project.code}` : project.name}
                      {sit && " • SIT"}
                      {testing && " • UAT"}
                    </Pill>
                  </div>
                </DialogDescription>
              </div>
            </DialogHeader>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.55fr)]">
              {/* Kiri: temuan open */}
              <section className="flex min-w-0 flex-col px-6 py-6">
                <div className="mb-6 flex items-center justify-between gap-3">
                  <h4 className="text-base font-semibold text-slate-900">
                    Open Findings
                  </h4>
                  <Pill>{totalOpen} Active Findings</Pill>
                </div>

                <div className="grid items-center gap-8 sm:grid-cols-[184px_1fr_1fr]">
                  <div className="relative mx-auto h-[184px] w-[184px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={
                            totalOpen === 0
                              ? [{ name: "Empty", value: 1 }]
                              : pie
                          }
                          dataKey="value"
                          nameKey="name"
                          innerRadius={47}
                          outerRadius={90}
                          paddingAngle={totalOpen === 0 ? 0 : 2}
                          stroke="#fff"
                          isAnimationActive={false}
                        >
                          {totalOpen === 0 ? (
                            <Cell fill="#e2e8f0" />
                          ) : (
                            pie.map((item) => (
                              <Cell
                                key={item.key}
                                fill={KATEGORI_COLOR[item.key]}
                              />
                            ))
                          )}
                        </Pie>
                        {totalOpen > 0 && <Tooltip />}
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      {score !== null ? (
                        <>
                          <span
                            className={`text-4xl font-bold leading-none tabular-nums ${nilaiAkhirTone(score)}`}
                          >
                            {score}
                          </span>
                          <span className="mt-1.5 text-xs text-slate-400">
                            Score / 100
                          </span>
                        </>
                      ) : (
                        <span className="px-8 text-center text-xs text-slate-400">
                          no findings yet
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 self-start">
                    <Eyebrow>Category</Eyebrow>
                    <div className="divide-y divide-slate-100">
                      {KATEGORI_ORDER.map((name) => (
                        <Row
                          key={name}
                          label={KATEGORI_LABEL[name]}
                          dot={KATEGORI_COLOR[name]}
                          value={row.allSum.byKategori[name] || 0}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="min-w-0 self-start">
                    <Eyebrow>Queue</Eyebrow>
                    <div className="divide-y divide-slate-100">
                      {TURNS.map(([key, label]) => (
                        <Row key={key} label={label} value={turns[key] || 0} />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-slate-200 pt-4 text-sm">
                  <span className="flex flex-wrap items-center gap-2 tabular-nums text-slate-800">
                    <CalendarDays className="h-4 w-4 text-slate-500" />
                    {sit || testing ? (
                      [
                        ["SIT", sit],
                        ["UAT", testing],
                      ]
                        .filter(([, period]) => period)
                        .map(([label, period]) => (
                          <span key={label}>
                            {label}: {dateOf(period.start_date)} –{" "}
                            {dateOf(period.end_date) || "open"}
                          </span>
                        ))
                    ) : (
                      <span className="text-slate-400">No SIT/UAT yet</span>
                    )}
                  </span>
                  <span className="tabular-nums text-slate-500">
                    SIT: {row.sitOpen} · UAT:{" "}
                    {row.allSum.open - row.prodOpen - row.sitOpen} · Production:{" "}
                    {row.prodOpen} ·{" "}
                    <span className="font-semibold text-slate-900">
                      Total: {totalOpen}
                    </span>
                  </span>
                </div>
              </section>

              {/* Kanan: detail proyek */}
              <section className="flex min-w-0 flex-col border-t border-slate-200 px-6 py-6 lg:border-l lg:border-t-0">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <h4 className="text-base font-semibold text-slate-900">
                    Team Members
                  </h4>
                  <Pill>
                    <Users className="h-3.5 w-3.5 text-slate-500" />
                    {memberCount} Members
                  </Pill>
                </div>

                {pic ? (
                  <div className="flex items-center gap-3">
                    <Avatar person={pic} size="h-8 w-8 text-xs" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-slate-900">
                        {pic.name}
                      </div>
                      <div className="text-xs text-slate-500">PIC Lead</div>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-slate-400">No PIC Lead yet</div>
                )}

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-slate-900">
                    Assignees ({assignees.length})
                  </span>
                </div>
                {assignees.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-400">
                    No assignees yet.
                  </p>
                ) : (
                  <ul className="mt-3 grid max-h-[300px] grid-cols-1 gap-x-4 gap-y-3 overflow-y-auto sm:grid-cols-2">
                    {assignees.map((person) => (
                      <li
                        key={person.id}
                        className="flex min-w-0 items-center gap-3"
                      >
                        <Avatar person={person} size="h-7 w-7 text-[11px]" />
                        <div className="min-w-0">
                          <div className="truncate text-sm text-slate-900">
                            {person.name}
                          </div>
                          {person.role && (
                            <div className="truncate text-xs text-slate-500">
                              {person.role}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-auto pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-slate-900">
                      Completion Progress
                    </span>
                    <Pill>
                      {row.allSum.total
                        ? `${closedPct}% Complete (${row.allSum.closed} of ${row.allSum.total} closed)`
                        : "No findings yet"}
                    </Pill>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${closedPct}%` }}
                    />
                  </div>
                  {[
                    ["SIT", sit],
                    ["UAT", testing],
                  ]
                    .filter(([, period]) => period?.end_date)
                    .map(([label, period]) => (
                      <div key={label} className="mt-3 text-xs text-slate-500">
                        Target: {dateOf(period.end_date)} • {label}
                      </div>
                    ))}
                </div>
              </section>
            </div>

            {/* Bawah: riwayat terbaru sebagai timeline */}
            <section className="border-t border-slate-200 px-6 py-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h4 className="text-base font-semibold text-slate-900">
                  Recent Activity
                </h4>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-full text-xs"
                  onClick={() => onOpenLog(project.id)}
                  data-testid="qa-project-summary-open-log"
                >
                  Open findings log →
                </Button>
              </div>
              {history.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No activity yet.
                </p>
              ) : (
                <ol
                  className="max-h-72 overflow-y-auto pr-1"
                  data-testid="qa-project-history"
                >
                  {history.map((event, index) => (
                    <li
                      key={`${event.bugRef}-${event.key}-${index}`}
                      className="relative flex gap-3 pb-4 last:pb-0"
                    >
                      {index < history.length - 1 && (
                        <span className="absolute left-[4px] top-3 h-full w-px bg-slate-200" />
                      )}
                      <span
                        className={`relative mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white ${
                          TONE_DOT[event.tone] || "bg-slate-400"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                            {event.bugRef}
                          </span>
                          <span className="font-medium text-slate-900">
                            {event.label}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs tabular-nums text-slate-500">
                          {event.by || "—"} · {stampOf(event.at)}
                        </div>
                        {event.note && (
                          <p
                            className="mt-1 line-clamp-2 border-l-2 border-slate-200 pl-2 text-xs text-slate-600"
                            title={event.note}
                          >
                            {event.note}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
