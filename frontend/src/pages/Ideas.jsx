import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowClockwise,
  CaretDown,
  DownloadSimple,
  FolderSimple,
  Lightbulb,
  MagnifyingGlass,
  Star,
  TrendUp,
  Users,
} from "@phosphor-icons/react";
import {
  fetchIdeaPeriods,
  fetchIdeaStats,
  fetchIdeas,
  fetchIdeaSummary,
  requestIdeaSummary,
  updateIdea,
} from "@/lib/api";
import { isAdminRole } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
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
import TablePager, { usePagination } from "@/components/TablePager";
import { dateOf } from "@/components/qa/ProjectSummaryDialog";
import { Smartphone } from "lucide-react";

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

// Bobot dari tombol bot (Krusial, Dongkrak Bisnis, Percepat Kerja, Nyaman Dipakai).
// Sama dengan ImpactWeights di backend dan CHECK di migrasi 024.
const IMPACT_LEVELS = [
  { value: 10, label: "Critical" },
  { value: 8, label: "Growth" },
  { value: 5, label: "Efficiency" },
  { value: 2, label: "Usability" },
];

// Ide lama tidak punya nilai: tampil "–".
const impactLabel = (value) =>
  IMPACT_LEVELS.find((l) => l.value === value)?.label || "–";

// Hitungan level yang ada di daftar ide, tertinggi dulu.
const countLevels = (list) =>
  IMPACT_LEVELS.map((l) => ({
    ...l,
    count: list.filter((i) => i.impact_rating === l.value).length,
  })).filter((l) => l.count > 0);

// "Critical 2 · Efficiency 1"
const levelText = (levels) =>
  levels.map((l) => `${l.label} ${l.count}`).join(" · ");

// Impact tertinggi dulu; ide tanpa nilai di akhir.
const byImpact = (a, b) => (b.impact_rating ?? 0) - (a.impact_rating ?? 0);

const SORTS = [
  { value: "impact", label: "Highest impact" },
  { value: "newest", label: "Newest" },
];

const ideaWord = (n) => `${n} idea${n === 1 ? "" : "s"}`;

const timeOf = (idea) => asDate(idea.created_at)?.getTime() || 0;

function Label({ children }) {
  return (
    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
      {children}
    </h4>
  );
}

// Deskripsi tema dari AI bisa memuat baris "• ...". Ambil kalimat pembukanya saja.
const themeLead = (description) =>
  (description || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^[•*-]\s/.test(l))
    .join(" ");

// Butir dari AI berbentuk "1. Prioritaskan - Tindakan. (Alasan: ...)".
const ACTION_TONES = {
  prioritaskan: "border-red-200 bg-red-50 text-red-700",
  pertimbangkan: "border-amber-200 bg-amber-50 text-amber-700",
  tunda: "border-slate-200 bg-slate-100 text-slate-600",
};
const parseAction = (line) => {
  const m = String(line).match(
    /^\s*(?:\d+[.)]\s*)?(Prioritaskan|Pertimbangkan|Tunda)\s*[-–:]\s*(.*)$/i,
  );
  const label = m ? m[1] : null;
  const rest = (m ? m[2] : String(line)).trim();
  const why = rest.match(/\(Alasan:\s*(.*)\)\s*\.?$/i);
  return {
    label,
    tone: label ? ACTION_TONES[label.toLowerCase()] : "",
    text: (why ? rest.slice(0, why.index) : rest).trim().replace(/[\s.]+$/, ""),
    reason: why ? why[1].trim() : "",
  };
};

// Ide asli satu tema dari idea_ids, impact tertinggi lalu yang terbaru. Dipakai layar dan file Word.
const themeIdeas = (theme, byId) =>
  (theme.idea_ids || [])
    .map((id) => byId.get(id))
    .filter(Boolean)
    .sort((a, b) => byImpact(a, b) || timeOf(b) - timeOf(a) || a.id - b.id);

const esc = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const DOC_STYLE = `
@page { size: A4; margin: 2cm; }
body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #1f2937; }
p { margin: 0 0 6pt; }
.kicker { font-size: 8pt; color: #6b7280; letter-spacing: 0.5pt; margin: 0; }
h1 { font-size: 18pt; font-weight: bold; color: #111827; margin: 0; }
.meta { font-size: 9pt; color: #6b7280; margin: 0 0 10pt; padding-bottom: 6pt; border-bottom: 2pt solid #1e3a8a; }
h2 { font-size: 13pt; font-weight: bold; color: #1e3a8a; margin: 16pt 0 6pt; }
h3 { font-size: 11pt; font-weight: bold; color: #111827; margin: 12pt 0 2pt; }
h3 span, .muted { font-weight: normal; color: #6b7280; }
table { border-collapse: collapse; width: 100%; margin: 4pt 0 8pt; }
th, td { border: 0.75pt solid #d1d5db; padding: 4pt 6pt; font-size: 10pt; vertical-align: top; }
th { background: #f3f4f6; font-weight: bold; text-align: left; }
.c { text-align: center; }
.kpi td { text-align: center; padding: 8pt 6pt; }
.kpi b { font-size: 16pt; color: #111827; }
.kpi span { font-size: 9pt; color: #6b7280; }
.quote { border-left: 3pt solid #047857; padding: 2pt 0 2pt 8pt; margin: 8pt 0; }
.quote .label { font-size: 8pt; font-weight: bold; color: #047857; margin: 0; }
`;

const summaryDoc = (s, stats, ideas) => {
  const byId = new Map(ideas.map((i) => [i.id, i]));
  const total = stats?.total_ideas || 0;
  const made = dateOf(asDate(s.completed_at));
  const count = s.idea_count_at_generation ?? total;
  const themes = [...(s.themes || [])].sort(
    (a, b) => b.idea_count - a.idea_count,
  );
  const parts = [
    `<p class="kicker">SOPRA PM · IDEAS</p>`,
    `<h1>Ideas summary — ${esc(monthLabel(s.period))}</h1>`,
    `<p class="meta">${made ? `Made ${esc(made)} from ` : ""}${esc(ideaWord(count))}</p>`,
  ];
  if (stats) {
    const kpi = [
      [total, "Ideas"],
      [stats.project_count ?? 0, "Projects"],
      [stats.avg_impact != null ? `${stats.avg_impact}/10` : "-", "Avg impact"],
      [
        stats.levels?.find((l) => l.impact_rating === 10)?.count ?? 0,
        "Critical",
      ],
    ];
    parts.push(
      `<table class="kpi"><tr>${kpi
        .map(([v, l]) => `<td><b>${esc(v)}</b><br><span>${l}</span></td>`)
        .join("")}</tr></table>`,
    );
  }
  parts.push("<h2>Summary</h2>");
  (s.summary || "")
    .split(/\r?\n+/)
    .filter((l) => l.trim())
    .forEach((l) => parts.push(`<p>${esc(l.trim())}</p>`));
  if (s.impact_highlight) {
    parts.push(
      `<div class="quote"><p class="label">HIGHEST IMPACT</p><p>${esc(s.impact_highlight)}</p></div>`,
    );
  }
  if (s.action_plan?.length) {
    parts.push("<h2>Action plan</h2>");
    s.action_plan.forEach((line, n) => {
      const a = parseAction(line);
      parts.push(
        `<p><b>${n + 1}. ${a.label ? `${esc(a.label)} — ` : ""}</b>${esc(a.text)}${a.reason ? `<br><span class="muted">${esc(a.reason)}</span>` : ""}</p>`,
      );
    });
  }
  if (themes.length) {
    parts.push("<h2>Themes</h2>");
    themes.forEach((t, n) => {
      const list = themeIdeas(t, byId);
      const mix = levelText(countLevels(list));
      parts.push(
        `<h3>${n + 1}. ${esc(t.name)} <span>· ${esc(ideaWord(t.idea_count))}${mix ? ` · ${esc(mix)}` : ""}</span></h3>`,
      );
      const lead = themeLead(t.description);
      if (lead) parts.push(`<p class="muted">${esc(lead)}</p>`);
      if (list.length) {
        parts.push(
          `<table><tr><th style="width:28pt">No</th><th>Idea</th><th style="width:110pt">Project</th><th style="width:90pt">Reporter</th><th style="width:70pt">Impact</th></tr>${list
            .map(
              (i, k) =>
                `<tr><td>${k + 1}${i.is_shortlisted ? " ★" : ""}</td><td>${esc(i.idea)}${i.team_note ? `<br><span class="muted">Note: ${esc(i.team_note)}</span>` : ""}</td><td>${esc(i.project_name)}</td><td>${esc(i.reporter_name)}</td><td>${esc(impactLabel(i.impact_rating))}</td></tr>`,
            )
            .join("")}</table>`,
        );
      }
    });
  }
  if (stats?.projects?.length) {
    parts.push(
      `<h2>Ideas by project</h2><table><tr><th>Project</th><th class="c">Ideas</th><th class="c">Share</th></tr>${stats.projects
        .map(
          (p) =>
            `<tr><td>${esc(p.project_name)}</td><td class="c">${p.idea_count}</td><td class="c">${percent(p.idea_count, total)}%</td></tr>`,
        )
        .join("")}</table>`,
    );
  }
  if (stats) {
    parts.push(
      `<h2>Ideas by impact</h2><table><tr><th>Level</th><th class="c">Weight</th><th class="c">Ideas</th><th class="c">Share</th></tr>${IMPACT_LEVELS.map(
        (l) => {
          const n =
            stats.levels?.find((x) => x.impact_rating === l.value)?.count ?? 0;
          return `<tr><td>${l.label}</td><td class="c">${l.value}</td><td class="c">${n}</td><td class="c">${percent(n, total)}%</td></tr>`;
        },
      ).join("")}</table>`,
    );
  }
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Ideas summary ${esc(s.period)}</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]--><style>${DOC_STYLE}</style></head><body>${parts.join("\n")}</body></html>`;
};

const downloadSummaryDoc = (s, stats, ideas) => {
  const url = URL.createObjectURL(
    new Blob([`\ufeff${summaryDoc(s, stats, ideas)}`], {
      type: "application/msword",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `ideas-summary-${s.period}.doc`;
  link.click();
  URL.revokeObjectURL(url);
};

function ActionPlan({ items }) {
  if (!items?.length) return null;
  return (
    <div
      className="mt-6 border-t border-slate-200 pt-5"
      data-testid="ideas-action-plan"
    >
      <h3 className="text-sm font-semibold text-slate-900">
        Action plan{" "}
        <span className="font-normal text-slate-500">{items.length}</span>
      </h3>

      <ol className="mt-3 space-y-2.5">
        {items.map((line, n) => {
          const a = parseAction(line);
          return (
            <li key={n} className="flex gap-3 text-sm">
              <span className="w-4 shrink-0 text-right tabular-nums text-slate-400">
                {n + 1}
              </span>
              <div className="min-w-0">
                {a.label && (
                  <span
                    className={`mr-2 inline-flex rounded border px-1.5 py-0.5 text-[11px] font-medium ${a.tone}`}
                  >
                    {a.label}
                  </span>
                )}
                <span className="leading-relaxed text-slate-800">{a.text}</span>
                {a.reason && (
                  <p className="mt-0.5 text-xs text-slate-500">{a.reason}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ImpactBadge({ value }) {
  if (value == null) return <span className="text-xs text-slate-400">–</span>;
  return (
    <span
      className="inline-flex shrink-0 items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600"
      title={`Impact ${value}/10`}
    >
      {impactLabel(value)}
    </span>
  );
}

// Tanda shortlist untuk tim; pelapor tidak melihatnya.
function ShortlistStar({ idea, onPatch }) {
  const on = Boolean(idea.is_shortlisted);
  return (
    <button
      type="button"
      onClick={() => onPatch(idea, { is_shortlisted: !on })}
      aria-pressed={on}
      aria-label={on ? "Remove from shortlist" : "Add to shortlist"}
      title={on ? "Shortlisted · click to remove" : "Add to shortlist"}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-slate-100 ${
        on ? "text-amber-500" : "text-slate-300 hover:text-slate-500"
      }`}
      data-testid={`idea-star-${idea.id}`}
    >
      <Star size={16} weight={on ? "fill" : "regular"} />
    </button>
  );
}

const NOTE_MAX = 1000;

// Satu catatan tim per ide. Kosongkan lalu Save untuk menghapus.
function IdeaNote({ idea, onPatch }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const open = () => {
    setText(idea.team_note || "");
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    const ok = await onPatch(idea, { team_note: text.trim() });
    setSaving(false);
    if (ok) setEditing(false);
  };

  if (editing) {
    return (
      <div className="mt-2 space-y-1.5">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              save();
            } else if (e.key === "Escape") {
              setEditing(false);
            }
          }}
          maxLength={NOTE_MAX}
          rows={2}
          autoFocus
          placeholder="Note for the team. Reporters don't see this."
          className="block w-full resize-y rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          data-testid={`idea-note-input-${idea.id}`}
        />
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            className="h-7 px-2.5"
            onClick={save}
            disabled={saving}
            data-testid={`idea-note-save-${idea.id}`}
          >
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2.5"
            onClick={() => setEditing(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <span className="ml-auto text-[11px] tabular-nums text-slate-400">
            {text.length}/{NOTE_MAX}
          </span>
        </div>
      </div>
    );
  }

  if (!idea.team_note) {
    return (
      <button
        type="button"
        onClick={open}
        className="mt-1 block text-xs font-medium text-slate-400 hover:text-blue-600"
        data-testid={`idea-note-add-${idea.id}`}
      >
        Add note
      </button>
    );
  }

  return (
    <p
      className="mt-1.5 rounded-md bg-slate-50 px-2.5 py-1.5 text-xs leading-relaxed text-slate-700"
      data-testid={`idea-note-${idea.id}`}
    >
      <span className="font-semibold text-slate-500">Note: </span>
      <span className="whitespace-pre-line">{idea.team_note}</span>
      <span className="text-slate-400">
        {" "}
        — {idea.note_by_name || "Team"}
        {idea.note_at && `, ${dateOf(asDate(idea.note_at))}`}
      </span>
      <button
        type="button"
        onClick={open}
        className="ml-2 font-medium text-blue-600 hover:text-blue-700"
        data-testid={`idea-note-edit-${idea.id}`}
      >
        Edit
      </button>
    </p>
  );
}

function ThemeRow({ theme, open, onToggle, onPatch }) {
  return (
    <li data-testid="ideas-theme">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start gap-3 py-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-900">
            {theme.name}
          </div>
          {theme.lead && (
            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
              {theme.lead}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          <span className="text-xs tabular-nums text-slate-600">
            {ideaWord(theme.count)}
          </span>
          {theme.mix && (
            <span className="hidden text-xs text-slate-400 md:inline">
              {theme.mix}
            </span>
          )}
          <CaretDown
            size={14}
            className={`text-slate-400 ${open ? "rotate-180" : ""}`}
          />
        </div>
      </button>
      {open && theme.ideas.length > 0 && (
        <ul className="mb-3 divide-y divide-slate-100 border-t border-slate-100">
          {theme.ideas.map((i, n) => (
            <li
              key={i.id}
              className="flex items-start gap-2 py-2"
              data-testid={`theme-idea-${i.id}`}
            >
              <ShortlistStar idea={i} onPatch={onPatch} />
              <span className="w-6 shrink-0 pt-1 text-xs tabular-nums text-slate-400">
                {n + 1}.
              </span>
              <div className="min-w-0 flex-1 pt-0.5 text-sm text-slate-800">
                {i.idea}
                <span className="block text-xs text-slate-400 sm:hidden">
                  {i.project_name} · {i.reporter_name}
                </span>
                <span className="hidden text-xs text-slate-400 sm:block">
                  {i.reporter_name}
                  {i.created_at && ` · ${dateOf(asDate(i.created_at))}`}
                </span>
                <IdeaNote idea={i} onPatch={onPatch} />
              </div>
              <span className="mt-0.5 hidden max-w-[14rem] shrink-0 truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 sm:inline">
                {i.project_name}
              </span>
              <span className="mt-0.5">
                <ImpactBadge value={i.impact_rating} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

// sm: chip di tab Summary. md: setinggi dropdown di toolbar tab Ideas.
function ShortlistChip({ active, count, onClick, testId, size = "sm" }) {
  const md = size === "md";
  const base = md
    ? "h-10 gap-1.5 rounded-lg px-3 text-sm"
    : "gap-1 rounded-md px-2.5 py-1 text-xs";
  const tone = active
    ? "border-amber-300 bg-amber-50 text-amber-700"
    : md
      ? "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      : "border-slate-200 text-slate-600 hover:bg-slate-50";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!count && !active}
      aria-pressed={active}
      className={`inline-flex items-center border font-medium disabled:cursor-not-allowed disabled:opacity-40 ${base} ${tone}`}
      data-testid={testId}
    >
      <Star size={md ? 14 : 12} weight={active ? "fill" : "regular"} />
      Shortlisted
      <span className="tabular-nums text-slate-400">{count}</span>
    </button>
  );
}

function SummarySection({
  summary,
  stats,
  ideas,
  requesting,
  onRequest,
  onPatch,
}) {
  const status = summary?.status || "None";
  // Hasil terakhir yang berhasil tetap tersimpan walau Regenerate sedang jalan atau gagal.
  const hasResult = Boolean(summary?.summary);
  const waiting = status === "Requested" && !summary.timed_out;
  const busy = requesting || waiting;
  const noIdeas = !summary?.current_idea_count;
  const failed =
    status === "Failed" || (status === "Requested" && summary.timed_out);
  const stale =
    hasResult &&
    !waiting &&
    !failed &&
    summary.current_idea_count > (summary.idea_count_at_generation ?? 0);

  const [query, setQuery] = useState("");
  const [projectId, setProjectId] = useState(ALL);
  const [level, setLevel] = useState(null);
  const [starredOnly, setStarredOnly] = useState(false);
  const [opened, setOpened] = useState(() => new Set([0]));

  const byId = useMemo(() => new Map(ideas.map((i) => [i.id, i])), [ideas]);

  // Tema dengan ide aslinya, setelah filter, pencarian, dan urutan.
  const themes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = projectId !== ALL || level !== null || starredOnly;
    const matchFilter = (i) =>
      (projectId === ALL || String(i.project_id) === projectId) &&
      (!level || i.impact_rating === level) &&
      (!starredOnly || i.is_shortlisted);
    const list = (summary?.themes || [])
      .map((t, index) => {
        const all = themeIdeas(t, byId);
        const lead = themeLead(t.description);
        let shown = all.filter(matchFilter);
        let viaIdea = false;
        if (q) {
          const themeHit =
            t.name.toLowerCase().includes(q) || lead.toLowerCase().includes(q);
          if (!themeHit) {
            shown = shown.filter(
              (i) =>
                i.idea.toLowerCase().includes(q) ||
                (i.reporter_name || "").toLowerCase().includes(q),
            );
            viaIdea = shown.length > 0;
            if (!viaIdea) return null;
          }
        }
        if (filtered && !shown.length) return null;
        const narrowed = filtered || viaIdea;
        return {
          index,
          name: t.name,
          lead,
          ideas: shown,
          viaIdea,
          count: narrowed ? shown.length : t.idea_count,
          mix: levelText(countLevels(shown)),
        };
      })
      .filter(Boolean);
    return list.sort((a, b) => b.count - a.count || a.index - b.index);
  }, [summary, byId, query, projectId, level, starredOnly]);

  const starredCount = ideas.filter((i) => i.is_shortlisted).length;

  const allOpen = themes.length > 0 && themes.every((t) => opened.has(t.index));
  const toggle = (index) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  return (
    <div
      className="overflow-hidden rounded-sm border border-slate-200 bg-white"
      data-testid="ideas-summary"
    >
      <section className="min-w-0 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Summary</Label>
          <div className="flex gap-1.5">
            {hasResult && (
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => downloadSummaryDoc(summary, stats, ideas)}
                data-testid="ideas-summary-download"
              >
                <DownloadSimple size={14} />
                Export
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={onRequest}
              disabled={busy || noIdeas}
              data-testid="ideas-summary-request"
            >
              <ArrowClockwise size={14} />
              {hasResult ? "Regenerate" : failed ? "Try again" : "Generate"}
            </Button>
          </div>
        </div>

        {hasResult && summary.completed_at && (
          <p className="mt-0.5 text-xs text-slate-500">
            Made {dateOf(asDate(summary.completed_at))} from{" "}
            {ideaWord(summary.idea_count_at_generation)}
          </p>
        )}
        {waiting && (
          <p className="mt-0.5 text-xs text-amber-600">
            {hasResult
              ? "Generating a new summary… The previous one stays until it is ready."
              : "Being generated…"}
          </p>
        )}

        {noIdeas && (
          <p className="mt-3 text-sm text-slate-500">
            No ideas this month yet.
          </p>
        )}

        {failed &&
          (hasResult ? (
            <p
              className="mt-3 rounded-md bg-amber-50 p-2.5 text-sm text-amber-800"
              data-testid="ideas-summary-failed"
            >
              Couldn't regenerate
              {status === "Failed" ? "" : " (no reply from the AI team)"}.
              Showing the previous summary. You can try again.
            </p>
          ) : (
            <p
              className="mt-3 rounded-md bg-red-50 p-2.5 text-sm text-red-700"
              data-testid="ideas-summary-failed"
            >
              {status === "Failed"
                ? "The summary could not be generated."
                : "No reply from the AI team yet."}{" "}
              You can try again.
            </p>
          ))}

        {stale && (
          <p className="mt-3 rounded-md bg-amber-50 p-2.5 text-sm text-amber-800">
            Made from {summary.idea_count_at_generation} ideas, now there are{" "}
            {summary.current_idea_count}. Regenerate to include the new ones.
          </p>
        )}

        {status === "None" && !noIdeas && (
          <p className="mt-3 text-sm text-slate-500">
            No summary for this month yet.
          </p>
        )}

        {hasResult && (
          <>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-800">
              {summary.summary}
            </p>

            {summary.impact_highlight && (
              <div className="mt-4 border-l-2 border-emerald-600 pl-4">
                <p className="text-xs font-semibold text-emerald-700">
                  Highest impact
                </p>
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                  {summary.impact_highlight}
                </p>
              </div>
            )}

            <ActionPlan items={summary.action_plan} />

            {summary.themes.length > 0 && (
              <div className="mt-6 border-t border-slate-200 pt-5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Themes{" "}
                    <span className="font-normal text-slate-500">
                      {summary.themes.length}
                    </span>
                  </h3>
                  {themes.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setOpened(
                          allOpen
                            ? new Set()
                            : new Set(themes.map((t) => t.index)),
                        )
                      }
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                      data-testid="ideas-themes-toggle"
                    >
                      {allOpen ? "Collapse all" : "Expand all"}
                    </button>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[12rem] flex-1">
                    <MagnifyingGlass
                      size={14}
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search ideas, themes, or reporters"
                      className="h-9 pl-8"
                      data-testid="ideas-themes-search"
                    />
                  </div>
                  <div className="w-[200px]">
                    <Select value={projectId} onValueChange={setProjectId}>
                      <SelectTrigger
                        className="h-9"
                        data-testid="ideas-themes-project"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>All projects</SelectItem>
                        {(stats?.projects || []).map((p) => (
                          <SelectItem
                            key={p.project_id}
                            value={String(p.project_id)}
                            hint={p.idea_count}
                          >
                            {p.project_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-slate-500">Impact</span>
                  {[
                    { value: null, label: "All", count: null },
                    ...IMPACT_LEVELS.map((l) => ({
                      ...l,
                      count:
                        stats?.levels?.find((x) => x.impact_rating === l.value)
                          ?.count ?? 0,
                    })),
                  ].map((l) => {
                    const active = level === l.value;
                    return (
                      <button
                        key={l.label}
                        type="button"
                        disabled={l.count === 0}
                        onClick={() =>
                          setLevel(active && l.value ? null : l.value)
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
                          active
                            ? "border-blue-200 bg-blue-50 text-blue-700"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                        data-testid={`ideas-impact-${l.value || "all"}`}
                      >
                        {l.label}
                      </button>
                    );
                  })}
                  <span className="mx-1 h-4 w-px bg-slate-200" />
                  <ShortlistChip
                    active={starredOnly}
                    count={starredCount}
                    onClick={() => setStarredOnly((v) => !v)}
                    testId="ideas-themes-shortlisted"
                  />
                </div>

                {themes.length ? (
                  <ul className="mt-3 divide-y divide-slate-200 border-t border-slate-200">
                    {themes.map((t) => (
                      <ThemeRow
                        key={t.index}
                        theme={t}
                        open={opened.has(t.index) || t.viaIdea}
                        onToggle={() => toggle(t.index)}
                        onPatch={onPatch}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">
                    No themes match.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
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
  const [impactFilter, setImpactFilter] = useState(ALL);
  const [sort, setSort] = useState("impact");
  const [starredOnly, setStarredOnly] = useState(false);
  const [view, setView] = useState("ideas");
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
    setImpactFilter(ALL);
    setStarredOnly(false);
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
      summary?.summary &&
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

  // Bintang langsung berubah di layar; dikembalikan bila gagal disimpan.
  // Kedua tab membaca state ideas yang sama, jadi selalu sinkron.
  const patchIdea = async (idea, data) => {
    const swap = (next) =>
      setIdeas((list) => list.map((i) => (i.id === next.id ? next : i)));
    if ("is_shortlisted" in data) swap({ ...idea, ...data });
    try {
      swap(await updateIdea(idea.id, data));
      return true;
    } catch (e) {
      swap(idea);
      toast.error(errorText(e, "Couldn't save the change."));
      return false;
    }
  };

  const rows = useMemo(
    () =>
      ideas
        .filter(
          (i) =>
            (projectFilter === ALL || String(i.project_id) === projectFilter) &&
            (impactFilter === ALL ||
              String(i.impact_rating) === impactFilter) &&
            (!starredOnly || i.is_shortlisted),
        )
        .sort(
          (a, b) =>
            (sort === "impact" ? byImpact(a, b) : 0) ||
            timeOf(b) - timeOf(a) ||
            b.id - a.id,
        ),
    [ideas, projectFilter, impactFilter, starredOnly, sort],
  );
  const pager = usePagination(
    rows,
    `${period}|${projectFilter}|${impactFilter}|${starredOnly}|${sort}`,
  );
  const starredCount = ideas.filter((i) => i.is_shortlisted).length;
  const filteredList =
    projectFilter !== ALL || impactFilter !== ALL || starredOnly;
  const criticalCount =
    stats?.levels?.find((l) => l.impact_rating === 10)?.count ?? 0;

  if (!allowed) return <Navigate to="/" replace />;

  const exportCsv = () => {
    const cell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const columns = [
      "Project",
      "Idea",
      "Impact",
      "Weight",
      "Reporter",
      "Date",
      "Shortlisted",
      "Team note",
    ];
    const lines = rows.map((i) =>
      [
        i.project_name,
        i.idea,
        impactLabel(i.impact_rating),
        i.impact_rating ?? "",
        i.reporter_name,
        dateOf(asDate(i.created_at)) || "",
        i.is_shortlisted ? "Yes" : "",
        i.team_note || "",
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
            Monthly ideas from external reporters, with the impact they picked.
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
                      {monthLabel(p.period)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {error}
        </div>
      )}

      {!loading && !error && periods.length === 0 && (
        <div className="rounded-sm border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No ideas yet. They appear here once reporters send them from the bot.
        </div>
      )}

      {stats && (
        <>
          <div
            role="tablist"
            className="flex gap-1 border-b border-slate-200"
            data-testid="ideas-tabs"
          >
            {[
              { key: "ideas", label: "Ideas", count: ideas.length },
              { key: "summary", label: "Summary" },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={view === t.key}
                onClick={() => setView(t.key)}
                data-testid={`ideas-tab-${t.key}`}
                className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${
                  view === t.key
                    ? "border-blue-600 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {t.label}
                {t.count !== undefined && (
                  <span className="font-normal tabular-nums text-slate-400">
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {view === "ideas" && (
            <section className="space-y-4" data-testid="ideas-list">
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
                  icon={<TrendUp size={16} />}
                  iconClass="bg-emerald-50 text-emerald-600"
                  value={stats.avg_impact ?? "–"}
                  suffix={stats.avg_impact != null ? "/ 10" : undefined}
                  hint={`${criticalCount} critical · ${starredCount} shortlisted`}
                />
              </section>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-500">
                  {ideaWord(rows.length)}
                  {filteredList && ` of ${ideas.length}`}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <ShortlistChip
                    active={starredOnly}
                    count={starredCount}
                    onClick={() => setStarredOnly((v) => !v)}
                    testId="ideas-shortlisted-filter"
                    size="md"
                  />
                  <div className="w-[200px]">
                    <Select
                      value={projectFilter}
                      onValueChange={setProjectFilter}
                    >
                      <SelectTrigger
                        className="bg-white"
                        data-testid="ideas-project-filter"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>Project: All</SelectItem>
                        {stats.projects.map((p) => (
                          <SelectItem
                            key={p.project_id}
                            value={String(p.project_id)}
                          >
                            {p.project_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-[160px]">
                    <Select
                      value={impactFilter}
                      onValueChange={setImpactFilter}
                    >
                      <SelectTrigger
                        className="bg-white"
                        data-testid="ideas-impact-filter"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>Impact: All</SelectItem>
                        {IMPACT_LEVELS.map((l) => (
                          <SelectItem
                            key={l.value}
                            value={String(l.value)}
                            hint={
                              stats.levels?.find(
                                (x) => x.impact_rating === l.value,
                              )?.count ?? 0
                            }
                          >
                            {l.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-[160px]">
                    <Select value={sort} onValueChange={setSort}>
                      <SelectTrigger
                        className="bg-white"
                        data-testid="ideas-sort"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SORTS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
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
              </div>

              <div className="overflow-hidden rounded-sm border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[44rem] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/60 text-xs text-slate-500">
                      <tr>
                        <th className="w-12 py-3 pl-3 pr-0 font-semibold">
                          <span className="sr-only">Shortlisted</span>
                        </th>
                        <th className="px-4 py-3 font-semibold">Idea</th>
                        <th className="px-4 py-3 font-semibold">Impact</th>
                        <th className="px-4 py-3 font-semibold">Project</th>
                        <th className="px-4 py-3 font-semibold">Reporter</th>
                        <th className="px-4 py-3 font-semibold">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pager.pageRows.map((i) => (
                        <tr
                          key={i.id}
                          className="border-b border-slate-100 align-top last:border-0"
                          data-testid={`idea-row-${i.id}`}
                        >
                          <td className="py-2.5 pl-3 pr-0">
                            <ShortlistStar idea={i} onPatch={patchIdea} />
                          </td>
                          <td className="px-4 py-3 leading-relaxed text-slate-900">
                            {i.idea}
                            <IdeaNote idea={i} onPatch={patchIdea} />
                          </td>
                          <td className="px-4 py-3">
                            <ImpactBadge value={i.impact_rating} />
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {i.project_name}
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
                            colSpan={6}
                            className="px-4 py-10 text-center text-slate-400"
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
          )}

          {view === "summary" && (
            <SummarySection
              key={period}
              summary={summary}
              stats={stats}
              ideas={ideas}
              requesting={requesting}
              onRequest={requestSummary}
              onPatch={patchIdea}
            />
          )}
        </>
      )}
    </div>
  );
}
