import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Camera, Trash, X } from "@phosphor-icons/react";
import {
  createQaFinding,
  fetchQaProjects,
  fetchQaFindings,
  fetchQaPeriods,
  uploadQaAttachments,
} from "@/lib/api";
import { compressImages } from "@/lib/compressImage";
import {
  envLabel,
  QA_ENVIRONMENTS,
  QA_KATEGORI_LABEL,
  QA_KATEGORI_SEVERITY,
  qaCanTest,
} from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

const DRAFT_KEY = "qa-mobile-draft";
const PROJECT_KEY = "qa-mobile-project";
const ALLOWED = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
];
const MAX_BYTES = 10 * 1024 * 1024;
const CHIPS = ["Fatal", "Mayor", "Minor", "Kosmetik", "Usulan"];
const emptyForm = {
  projectId: "",
  environment: "Testing",
  title: "",
  description: "",
  kategori: "Minor",
  steps: "",
};

const label = "mb-1.5 block text-xs font-semibold text-slate-600";
const field =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";

export default function MobileReport() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [findings, setFindings] = useState([]);
  const [form, setForm] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      return saved ? { ...emptyForm, ...saved } : emptyForm;
    } catch {
      return emptyForm;
    }
  });
  const [files, setFiles] = useState([]);
  const [showSteps, setShowSteps] = useState(false);
  const [showError, setShowError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [compressing, setCompressing] = useState(0);
  const [viewing, setViewing] = useState(null);
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  useEffect(() => {
    Promise.all([fetchQaProjects(), fetchQaPeriods(), fetchQaFindings()])
      .then(([projectRows, periodRows, findingRows]) => {
        const active = projectRows.filter((p) => p.status !== "Archived");
        setProjects(active);
        setPeriods(periodRows);
        setFindings(findingRows);
        setForm((current) => {
          if (active.some((p) => String(p.id) === current.projectId))
            return current;
          let remembered = null;
          try {
            remembered = Number(localStorage.getItem(PROJECT_KEY)) || null;
          } catch {
            remembered = null;
          }
          const pick = active.find((p) => p.id === remembered) || active[0];
          return pick ? { ...current, projectId: String(pick.id) } : current;
        });
      })
      .catch(() => toast.error("Couldn't load application data."));
  }, []);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const project = projects.find((p) => p.id === Number(form.projectId));

  // Menu names already used on this app, offered as suggestions while typing.
  const suggestions = useMemo(
    () =>
      [
        ...new Set(
          findings
            .filter((f) => f.project_id === Number(form.projectId))
            .map((f) => f.title),
        ),
      ].slice(0, 30),
    [findings, form.projectId],
  );

  const previews = useMemo(
    () =>
      files.map((file) =>
        file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      ),
    [files],
  );
  useEffect(
    () => () => previews.forEach((url) => url && URL.revokeObjectURL(url)),
    [previews],
  );

  const addFiles = async (list) => {
    if (!list?.length) return;
    setCompressing((count) => count + 1);
    // Compress first, so a very large photo is not turned away by the 10 MB cap.
    // The list is copied before the first await, so resetting the input is safe.
    const prepared = await compressImages(list);
    setCompressing((count) => count - 1);
    const ok = [];
    prepared.forEach((file) => {
      if (!ALLOWED.includes(file.type))
        toast.error(`${file.name}: unsupported file type.`);
      else if (file.size > MAX_BYTES)
        toast.error(`${file.name}: larger than 10 MB.`);
      else ok.push(file);
    });
    if (ok.length) setFiles((current) => [...current, ...ok]);
  };

  const saveDraft = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
      toast.success("Draft saved");
    } catch {
      toast.error("Couldn't save the draft on this device.");
    }
  };

  const submit = async () => {
    if (!project) {
      toast.error("Select an application first.");
      return;
    }
    if (!form.title.trim() || !form.description.trim()) {
      setShowError(true);
      return;
    }
    setShowError(false);
    if (!project.qa_controller_ids?.length) {
      toast.error(`${project.name} has no QA controller yet.`);
      return;
    }
    const period = periods.find(
      (p) =>
        p.project_id === project.id &&
        p.environment === form.environment &&
        p.status === "Active",
    );
    if (!period) {
      toast.error(
        `${project.name} has no active ${envLabel(form.environment)} period.`,
      );
      return;
    }
    setBusy(true);
    try {
      const created = await createQaFinding({
        project_id: project.id,
        qa_controller_id: project.qa_controller_ids[0],
        qa_period_id: period.id,
        environment: form.environment,
        title: form.title.trim(),
        description: form.description.trim(),
        steps_to_reproduce: form.steps.trim() || null,
        kategori: form.kategori,
        severity: QA_KATEGORI_SEVERITY[form.kategori] || "Medium",
      });
      if (files.length) {
        try {
          await uploadQaAttachments(created.id, files, user?.id);
        } catch {
          toast.error("Finding sent, but the attachments failed to upload.");
        }
      }
      try {
        localStorage.removeItem(DRAFT_KEY);
        localStorage.setItem(PROJECT_KEY, String(project.id));
      } catch {
        // Convenience only.
      }
      toast.success("Finding sent");
      navigate("/m");
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Couldn't send the finding.",
      );
    } finally {
      setBusy(false);
    }
  };

  // Only testers may open the report form.
  if (!qaCanTest(user?.role)) return <Navigate to="/m" replace />;

  return (
    <div
      className="flex min-h-full flex-col bg-white"
      data-testid="mobile-report"
    >
      <header className="flex items-center justify-between px-4 py-4">
        <button type="button" onClick={() => navigate("/m")} aria-label="Close">
          <X size={22} />
        </button>
        <h1 className="text-base font-bold text-slate-900">Report finding</h1>
        <button
          type="button"
          onClick={saveDraft}
          className="text-sm font-semibold text-blue-600"
        >
          Draft
        </button>
      </header>

      <div className="flex-1 space-y-5 px-4 pb-4">
        <div>
          <label className={label}>Application</label>
          <select
            className={field}
            value={form.projectId}
            onChange={(e) => set({ projectId: e.target.value })}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={label}>Environment</label>
          <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1">
            {QA_ENVIRONMENTS.map((env) => (
              <button
                key={env}
                type="button"
                onClick={() => set({ environment: env })}
                className={`rounded-lg py-2 text-sm font-semibold ${
                  form.environment === env
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-500"
                }`}
              >
                {envLabel(env)}
              </button>
            ))}
          </div>
          {form.environment === "Production" && (
            <p className="mt-1.5 text-xs text-slate-500">
              Production findings go straight to the {project?.name || ""}{" "}
              developers.
            </p>
          )}
        </div>

        <div>
          <label className={label}>Menu</label>
          <Input
            list="mobile-menu-suggestions"
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="e.g. Login"
            className="h-12 rounded-xl"
            data-testid="mobile-title"
          />
          <datalist id="mobile-menu-suggestions">
            {suggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <div>
          <label className={label}>Finding log</label>
          <Textarea
            rows={4}
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="Describe the steps, the actual result and the expected result"
            className="rounded-xl"
            data-testid="mobile-description"
          />
          {showError && (
            <p className="mt-1 text-xs text-red-600">
              Menu and Finding log are required.
            </p>
          )}
        </div>

        <div>
          <label className={label}>Category</label>
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => set({ kategori: chip })}
                className={`rounded-full border px-4 py-2 text-sm ${
                  form.kategori === chip
                    ? "border-amber-400 bg-amber-100 font-semibold text-amber-800"
                    : "border-slate-300 text-slate-600"
                }`}
              >
                {form.kategori === chip ? "✓ " : ""}
                {QA_KATEGORI_LABEL[chip] || chip}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={label}>Attachments</label>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-xs text-slate-500"
            >
              <Camera size={24} />
              Camera
            </button>
            <button
              type="button"
              onClick={() => galleryRef.current?.click()}
              className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-xs text-slate-500"
            >
              Gallery
            </button>
            {files.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                className="relative h-24 w-24 overflow-hidden rounded-xl bg-slate-200"
              >
                {previews[index] && (
                  <button
                    type="button"
                    onClick={() =>
                      setViewing({ name: file.name, url: previews[index] })
                    }
                    aria-label={`View ${file.name}`}
                    data-testid="mobile-report-preview"
                    className="h-full w-full"
                  >
                    <img
                      src={previews[index]}
                      alt={file.name}
                      className="h-full w-full object-cover"
                    />
                  </button>
                )}
                <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/50 px-1 text-[10px] text-white">
                  {file.name}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFiles((current) => current.filter((_, i) => i !== index))
                  }
                  aria-label={`Remove ${file.name}`}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                >
                  <Trash size={12} />
                </button>
              </div>
            ))}
          </div>
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={galleryRef}
            type="file"
            multiple
            accept={ALLOWED.join(",")}
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowSteps((v) => !v)}
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-left text-sm font-medium text-blue-600"
          >
            {showSteps
              ? "− Hide steps to reproduce"
              : "+ Add steps to reproduce (optional)"}
          </button>
          {showSteps && (
            <Textarea
              rows={4}
              value={form.steps}
              onChange={(e) => set({ steps: e.target.value })}
              placeholder={"1. Open the page …\n2. Click …"}
              className="mt-2 rounded-xl"
            />
          )}
        </div>
      </div>

      <div className="sticky bottom-0 border-t border-slate-200 bg-white p-4">
        <Button
          className="h-12 w-full rounded-xl text-base"
          onClick={submit}
          disabled={busy || compressing > 0}
        >
          {busy
            ? "Sending…"
            : compressing > 0
              ? "Processing images…"
              : "Send finding"}
        </Button>
        <p className="mt-2 text-center text-xs text-slate-500">
          The finding is visible to the developers right away.
        </p>
      </div>

      <Dialog
        open={Boolean(viewing)}
        onOpenChange={(next) => !next && setViewing(null)}
      >
        <DialogContent className="max-h-[92dvh] overflow-auto">
          <DialogTitle className="truncate pr-6 text-sm">
            {viewing?.name}
          </DialogTitle>
          {viewing && (
            <img
              src={viewing.url}
              alt={viewing.name}
              className="mx-auto max-h-[78dvh] max-w-full object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
