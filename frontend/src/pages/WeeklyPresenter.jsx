import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  fetchPresentations,
  fetchProjects,
  fetchTeam,
  createPresentation,
  updatePresentation,
  deletePresentation,
  fetchPresentationQa,
  savePresentationQa,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CaretLeft, CaretRight, PencilSimple, Trash, VideoCamera } from "@phosphor-icons/react";

// Local formatting, never toISOString(): the dates here are calendar days, and
// east of UTC local midnight converts back to the previous UTC day, so every
// step through the weeks would silently lose one.
const toIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;

/** The Monday on or before a date — weeks are stored and shown by their Monday. */
const mondayOf = (value) => {
  const d = value ? new Date(`${String(value).slice(0, 10)}T00:00:00`) : new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toIso(d);
};

const addWeeks = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n * 7);
  return toIso(d);
};

const weekLabel = (iso) => {
  const start = new Date(`${iso}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const fmt = (d, withYear) =>
    d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      ...(withYear ? { year: "numeric" } : {}),
    });
  return `${fmt(start, false)} – ${fmt(end, true)}`;
};

const emptyForm = {
  id: null,
  project_id: "",
  presenter_id: "",
  title: "",
  description: "",
  url: "",
  // [{ question, answer }] in the order they are shown; null until the Q&A of
  // the recording being edited has loaded.
  qa: [],
  qaFailed: false,
};

export default function WeeklyPresenter() {
  const [week, setWeek] = useState(() => mondayOf());
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [team, setTeam] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = async (targetWeek) => {
    setLoading(true);
    try {
      const [p, pr, t] = await Promise.all([
        fetchPresentations({ week: targetWeek }),
        fetchProjects(),
        fetchTeam(),
      ]);
      setRows(p);
      setProjects(pr);
      setTeam(t);
      setError(null);
    } catch (e) {
      // A 404 here means the API predates this module, which is a different
      // problem from an empty week and deserves to say so.
      setError(
        e?.response?.status === 404
          ? "This API build has no /presentations endpoint yet — deploy the backend."
          : "Could not load presentations"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(week);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week]);

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const byProject = useMemo(() => {
    const map = new Map();
    rows.forEach((r) => {
      if (!map.has(r.project_id)) map.set(r.project_id, []);
      map.get(r.project_id).push(r);
    });
    return [...map.entries()].sort((a, b) =>
      (projectMap.get(a[0])?.name || "").localeCompare(projectMap.get(b[0])?.name || "")
    );
  }, [rows, projectMap]);

  const presenterCount = useMemo(
    () => new Set(rows.map((r) => r.presenter_id).filter(Boolean)).size,
    [rows]
  );

  const save = async () => {
    if (!form.project_id) return toast.error("Pick the project being presented");
    if (!form.url.trim()) return toast.error("Paste the YouTube link");
    setSaving(true);
    try {
      const payload = {
        project_id: Number(form.project_id),
        presenter_id: form.presenter_id ? Number(form.presenter_id) : null,
        week_start: week,
        title: form.title.trim() || null,
        description: form.description.trim() || null,
        url: form.url.trim(),
      };
      const saved = form.id
        ? await updatePresentation(form.id, payload)
        : await createPresentation(payload);
      // The Q&A hangs off the recording, so on create it needs the new id. The
      // save replaces the whole list: one that never loaded must not be sent,
      // or it would wipe what is there.
      if (form.qa && (form.qa.length > 0 || form.id)) {
        const presentationId = form.id || saved.id;
        try {
          await savePresentationQa(
            presentationId,
            form.qa
              .map((q) => ({ question: q.question.trim(), answer: q.answer.trim() }))
              .filter((q) => q.question.length > 0),
          );
        } catch {
          // Kept open as an edit, so saving again does not add it twice.
          setForm((f) => ({ ...f, id: presentationId }));
          toast.error("The recording was saved, but its Q&A was not. Save again to retry.");
          await load(week);
          return;
        }
      }
      toast.success(form.id ? "Presentation updated" : "Presentation added");
      setForm(emptyForm);
      await load(week);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row) => {
    try {
      await deletePresentation(row.id);
      toast.success("Removed");
      if (form.id === row.id) setForm(emptyForm);
      await load(week);
    } catch {
      toast.error("Delete failed");
    }
  };

  const edit = async (row) => {
    setForm({
      id: row.id,
      project_id: String(row.project_id),
      presenter_id: row.presenter_id ? String(row.presenter_id) : "",
      title: row.title || "",
      description: row.description || "",
      url: row.url || "",
      qa: null,
      qaFailed: false,
    });
    // Only fills a form still waiting on this recording.
    const settle = (patch) =>
      setForm((f) => (f.id === row.id && f.qa === null ? { ...f, ...patch } : f));
    try {
      const qa = await fetchPresentationQa(row.id);
      settle({ qa: (qa || []).map((q) => ({ question: q.question, answer: q.answer || "" })) });
    } catch {
      settle({ qaFailed: true });
    }
  };

  const setQa = (index, patch) =>
    setForm((f) => ({
      ...f,
      qa: f.qa.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  const addQa = () => setForm((f) => ({ ...f, qa: [...f.qa, { question: "", answer: "" }] }));
  const removeQa = (index) =>
    setForm((f) => ({ ...f, qa: f.qa.filter((_, i) => i !== index) }));

  return (
    <div className="space-y-4" data-testid="presenter-page">
      {/* Week picker — the whole page is scoped to one week */}
      <div className="bg-white border border-slate-200 rounded-sm px-4 py-3 flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setWeek(addWeeks(week, -1))}
            className="p-1.5 hover:bg-slate-100 rounded-sm text-slate-500"
            data-testid="presenter-week-prev"
            title="Previous week"
          >
            <CaretLeft size={16} weight="bold" />
          </button>
          <div className="text-center min-w-[12rem]">
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
              Presenting week
            </div>
            <div className="font-display font-bold text-slate-900" data-testid="presenter-week">
              {weekLabel(week)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWeek(addWeeks(week, 1))}
            className="p-1.5 hover:bg-slate-100 rounded-sm text-slate-500"
            data-testid="presenter-week-next"
            title="Next week"
          >
            <CaretRight size={16} weight="bold" />
          </button>
        </div>
        {week !== mondayOf() && (
          <Button
            variant="outline"
            onClick={() => setWeek(mondayOf())}
            className="rounded-sm h-8 text-xs"
          >
            This week
          </Button>
        )}
        <div className="ml-auto text-sm text-slate-600">
          <span className="font-mono font-bold text-slate-900">{rows.length}</span> video
          {rows.length === 1 ? "" : "s"} ·{" "}
          <span className="font-mono font-bold text-slate-900">{byProject.length}</span> project
          {byProject.length === 1 ? "" : "s"} ·{" "}
          <span className="font-mono font-bold text-slate-900">{presenterCount}</span> presenter
          {presenterCount === 1 ? "" : "s"}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[22rem_1fr] gap-4 items-start">
        {/* ---------------- entry form ---------------- */}
        <div className="bg-white border border-slate-200 rounded-sm p-4 space-y-3">
          <div className="font-display font-bold text-slate-900">
            {form.id ? "Edit entry" : "Add a presentation"}
          </div>

          <div>
            <Label className="text-xs font-mono uppercase tracking-widest text-slate-500">
              Presenter
            </Label>
            <Select
              value={form.presenter_id || "_none"}
              onValueChange={(v) =>
                setForm({ ...form, presenter_id: v === "_none" ? "" : v })
              }
            >
              <SelectTrigger className="rounded-sm mt-1" data-testid="presenter-member">
                <SelectValue placeholder="Who is presenting" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">No presenter</SelectItem>
                {team.map((m) => (
                  <SelectItem key={m.id} value={String(m.id)}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs font-mono uppercase tracking-widest text-slate-500">
              Project
            </Label>
            <Select
              value={form.project_id || "_none"}
              onValueChange={(v) =>
                setForm({ ...form, project_id: v === "_none" ? "" : v })
              }
            >
              <SelectTrigger className="rounded-sm mt-1" data-testid="presenter-project">
                <SelectValue placeholder="Project being presented" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_none">Pick a project</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs font-mono uppercase tracking-widest text-slate-500">
              Title
            </Label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Outbound scan box — new flow"
              className="rounded-sm mt-1"
              data-testid="presenter-title"
            />
          </div>

          <div>
            <Label className="text-xs font-mono uppercase tracking-widest text-slate-500">
              What is being shown
            </Label>
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={4}
              placeholder="A sentence or two so management knows what they are watching before it plays."
              className="rounded-sm mt-1"
              data-testid="presenter-description"
            />
          </div>

          <div>
            <Label className="text-xs font-mono uppercase tracking-widest text-slate-500">
              YouTube link
            </Label>
            <Input
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder="https://www.youtube.com/watch?v=..."
              className="rounded-sm mt-1 font-mono text-xs"
              data-testid="presenter-url"
            />
          </div>

          <div data-testid="presenter-qa">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-mono uppercase tracking-widest text-slate-500">
                Q&amp;A
              </Label>
              {form.qa && (
                <button
                  type="button"
                  onClick={addQa}
                  className="text-xs font-semibold text-[#0033CC] hover:underline"
                  data-testid="presenter-qa-add"
                >
                  + Add question
                </button>
              )}
            </div>

            {!form.qa ? (
              <p
                className={`text-xs mt-1 ${form.qaFailed ? "text-red-600" : "text-slate-400"}`}
                data-testid="presenter-qa-pending"
              >
                {form.qaFailed
                  ? "Could not load the Q&A. Saving will leave it as it is; press Edit again to retry."
                  : "Loading Q&A…"}
              </p>
            ) : form.qa.length === 0 ? (
              <p className="text-xs text-slate-400 mt-1">
                Questions raised about this recording, answered here so management can read
                them on the dashboard.
              </p>
            ) : (
              <div className="space-y-2 mt-2">
                {form.qa.map((row, i) => (
                  <div
                    key={i}
                    className="rounded-sm border border-slate-200 p-2 space-y-1.5"
                    data-testid={`presenter-qa-row-${i}`}
                  >
                    <div className="flex items-start gap-2">
                      <Input
                        value={row.question}
                        onChange={(e) => setQa(i, { question: e.target.value })}
                        placeholder="Question"
                        maxLength={500}
                        className="rounded-sm text-sm"
                        data-testid={`presenter-qa-question-${i}`}
                      />
                      <button
                        type="button"
                        onClick={() => removeQa(i)}
                        aria-label="Remove this question"
                        className="shrink-0 px-2 py-2 text-slate-400 hover:text-red-600"
                        data-testid={`presenter-qa-remove-${i}`}
                      >
                        <Trash size={14} />
                      </button>
                    </div>
                    <Textarea
                      value={row.answer}
                      onChange={(e) => setQa(i, { answer: e.target.value })}
                      placeholder="Answer (optional — leave blank to show it as still open)"
                      rows={2}
                      className="rounded-sm text-sm"
                      data-testid={`presenter-qa-answer-${i}`}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-1">
            <Button
              onClick={save}
              disabled={saving}
              className="rounded-sm bg-[#0033CC] hover:bg-[#0028A3] flex-1"
              data-testid="presenter-save"
            >
              {form.id ? "Save changes" : "Add to this week"}
            </Button>
            {form.id && (
              <Button
                variant="outline"
                onClick={() => setForm(emptyForm)}
                className="rounded-sm"
              >
                Cancel
              </Button>
            )}
          </div>

          <p className="text-[11px] text-slate-400">
            Entries appear on the Weekly Summary under the project, in the Videos tab.
          </p>
        </div>

        {/* ---------------- the week's entries ---------------- */}
        <div className="space-y-3">
          {error && (
            <div
              className="bg-amber-50 border border-amber-200 rounded-sm px-4 py-3 text-sm text-amber-900"
              data-testid="presenter-error"
            >
              {error}
            </div>
          )}

          {!error && loading && (
            <div className="bg-white border border-slate-200 rounded-sm p-10 text-center text-sm text-slate-400">
              Loading…
            </div>
          )}

          {!error && !loading && rows.length === 0 && (
            <div
              className="bg-white border border-slate-200 rounded-sm p-10 text-center"
              data-testid="presenter-empty"
            >
              <VideoCamera size={28} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                Nothing filed for this week
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Add the first presentation on the left, or step back a week.
              </p>
            </div>
          )}

          {byProject.map(([projectId, items]) => {
            const project = projectMap.get(projectId);
            return (
              <div
                key={projectId}
                className="bg-white border border-slate-200 rounded-sm overflow-hidden"
                data-testid={`presenter-group-${projectId}`}
              >
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                  <span
                    className="w-7 h-7 rounded-sm flex items-center justify-center text-[10px] font-bold text-white font-mono"
                    style={{ backgroundColor: project?.color || "#64748B" }}
                  >
                    {(project?.code || project?.name || "—").slice(0, 3).toUpperCase()}
                  </span>
                  <span className="font-display font-bold text-slate-900">
                    {project?.name || `Project ${projectId}`}
                  </span>
                  <span className="ml-auto text-[10px] font-mono uppercase tracking-widest text-slate-500">
                    {items.length} video{items.length === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {items.map((r) => (
                    <div
                      key={r.id}
                      className="px-4 py-3 flex gap-3 items-start"
                      data-testid={`presenter-row-${r.id}`}
                    >
                      <img
                        src={`https://i.ytimg.com/vi/${r.video_id}/default.jpg`}
                        alt=""
                        className="w-20 h-11 object-cover rounded-sm bg-slate-200 shrink-0"
                        loading="lazy"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900">
                          {r.title || "Untitled video"}
                        </div>
                        <div className="text-xs text-slate-500">
                          {r.presenter_name || "No presenter set"}
                        </div>
                        {r.description && (
                          <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">
                            {r.description}
                          </p>
                        )}
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-mono text-slate-400 hover:text-blue-600 break-all"
                        >
                          {r.url}
                        </a>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => edit(r)}
                          className="p-1.5 hover:bg-slate-100 rounded-sm text-slate-500"
                          title="Edit"
                          data-testid={`presenter-edit-${r.id}`}
                        >
                          <PencilSimple size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(r)}
                          className="p-1.5 hover:bg-red-50 rounded-sm text-slate-400 hover:text-red-600"
                          title="Remove"
                          data-testid={`presenter-delete-${r.id}`}
                        >
                          <Trash size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
