import { useMemo, useState } from "react";
import { toast } from "sonner";
import { FileText, UploadSimple, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { filesFromPaste } from "@/components/AttachmentPanel";
import StatusBadge from "@/components/external/StatusBadge";
import {
  ACCEPT,
  MAX_FILES,
  uploadFiles,
} from "@/components/external/uploadFiles";
import { envLabel, QA_KATEGORI_LABEL } from "@/lib/constants";
import { createExternalFinding } from "@/lib/externalApi";

// Pilihan lingkungan saat UAT dan Production sama-sama aktif.
const ENV_CHOICES = [
  { value: "Testing", label: "UAT", hint: "Test version" },
  {
    value: "Production",
    label: "Production",
    hint: "Live app used for daily work",
  },
];
const ENV_REQUIRED = "Choose where you found it.";

/** Dua kartu radio; tanpa pilihan awal supaya pelapor memilih sendiri. */
function EnvironmentChoice({ value, onChange, invalid }) {
  return (
    <div className="space-y-1.5">
      <Label id="env-label">
        Where did you find this? <span className="text-red-600">*</span>
      </Label>
      <div
        role="radiogroup"
        aria-labelledby="env-label"
        className="grid grid-cols-2 gap-2"
      >
        {ENV_CHOICES.map((c) => {
          const on = value === c.value;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(c.value)}
              data-testid={`portal-env-${c.label.toLowerCase()}`}
              className={`flex items-start gap-2 rounded-lg border p-3 text-left ${
                on
                  ? "border-blue-600 bg-blue-50"
                  : invalid
                    ? "border-red-300 bg-white"
                    : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  on ? "border-blue-600" : "border-slate-300"
                }`}
              >
                {on && <span className="h-2 w-2 rounded-full bg-blue-600" />}
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900">
                  {c.label}
                </span>
                <span className="block text-xs text-slate-500">{c.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const fieldCls =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm";

// Sama dengan kategori yang diterima API eksternal.
const CATEGORIES = ["Fatal", "Mayor", "Minor", "Kosmetik", "Usulan", "Data"];

// Kata umum yang membuat judul tidak terkait terlihat mirip.
const COMMON_WORDS = ["menu", "page", "halaman", "the", "and", "dan", "yang"];

const wordsOf = (text = "") =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !COMMON_WORDS.includes(word));

/** Maksimal 3 temuan terbuka di proyek yang sama dengan kata judul yang mirip. */
function findSimilar(findings, projectId, title) {
  const words = [...new Set(wordsOf(title))];
  if (!words.length) return [];
  return findings
    .filter((f) => f.project_id === projectId && f.status !== "Closed")
    .map((finding) => {
      const other = wordsOf(finding.title);
      const score = words.filter((word) =>
        other.some((o) => o.startsWith(word)),
      ).length;
      return { finding, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ finding }) => finding);
}

export default function PortalReportDrawer({
  project,
  findings,
  onClose,
  onCreated,
}) {
  // Bila UAT dan Production sama-sama aktif, pelapor wajib memilih sendiri
  // (tanpa pilihan awal). Bila hanya satu yang aktif, itulah yang dipakai.
  const both = !!project.uat_active && !!project.production_active;
  const [environment, setEnvironment] = useState(
    both ? null : project.uat_active ? "Testing" : "Production",
  );
  const [envMissing, setEnvMissing] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    kategori: "Minor",
  });
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const similar = useMemo(
    () => findSimilar(findings, project.id, form.title),
    [findings, project.id, form.title],
  );

  const addFiles = (picked) => {
    if (files.length + picked.length > MAX_FILES)
      toast.warning(`Up to ${MAX_FILES} files per report.`);
    setFiles([...files, ...picked].slice(0, MAX_FILES));
  };

  const filled =
    !!form.title.trim() || !!form.description.trim() || files.length > 0;

  const onPaste = (e) => {
    // Salinan dari Excel atau Word membawa teks dan gambar; yang dipakai teksnya.
    if (saving || e.clipboardData?.types?.includes("text/plain")) return;
    const pasted = filesFromPaste(e);
    if (!pasted.length) return;
    e.preventDefault();
    addFiles(pasted);
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!environment) {
      setEnvMissing(true);
      setError(ENV_REQUIRED);
      return;
    }
    if (!form.title.trim() || !form.description.trim()) {
      setError("Menu and Finding log are required.");
      return;
    }
    setSaving(true);
    try {
      const finding = await createExternalFinding({
        ...form,
        project_id: project.id,
        environment,
      });
      const failed = await uploadFiles(finding.id, files);
      toast.success(
        `${finding.bug_ref} reported to ${envLabel(finding.environment || environment)}`,
      );
      if (failed.length)
        toast.warning(
          `${failed.length} of ${files.length} attachments failed. Open the report to add them again.`,
          {
            description: failed.map((f) => `${f.name}: ${f.message}`).join(" "),
            duration: 10000,
          },
        );
      onCreated(finding);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(
        typeof detail === "string" ? detail : "Could not send the report.",
      );
      setSaving(false);
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && !saving && onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-[560px]"
        onPaste={onPaste}
        // Salah klik di luar tidak boleh menghapus tulisan pelapor.
        onInteractOutside={(e) => filled && e.preventDefault()}
        data-testid="portal-report-drawer"
      >
        <SheetHeader className="border-b border-slate-200 px-4 py-3 text-left">
          <SheetTitle className="text-lg font-semibold text-slate-900">
            Add finding
          </SheetTitle>
          <SheetDescription className="text-xs text-slate-500">
            {project.name}
            {!both && ` · Reporting to ${envLabel(environment)}`}
          </SheetDescription>
        </SheetHeader>
        <form
          id="portal-report-form"
          onSubmit={submit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4"
        >
          {both && (
            <EnvironmentChoice
              value={environment}
              onChange={(value) => {
                setEnvironment(value);
                setEnvMissing(false);
                if (error === ENV_REQUIRED) setError("");
              }}
              invalid={envMissing}
            />
          )}
          <div className="space-y-1.5">
            <Label htmlFor="title">Menu</Label>
            <Input
              id="title"
              maxLength={240}
              placeholder="e.g. Login"
              value={form.title}
              onChange={set("title")}
            />
            {similar.length > 0 && (
              <div
                className="rounded-lg border border-amber-200 bg-amber-50 p-3"
                data-testid="portal-similar"
              >
                <div className="text-xs font-medium text-amber-800">
                  Possibly already reported
                </div>
                <ul className="mt-2 space-y-2">
                  {similar.map((f) => (
                    <li
                      key={f.id}
                      className="flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div
                          className="truncate text-sm text-slate-800"
                          title={f.title}
                        >
                          {f.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          {f.bug_ref} · {envLabel(f.environment)}
                          {f.is_mine && " · Mine"}
                        </div>
                      </div>
                      <StatusBadge status={f.status} />
                    </li>
                  ))}
                </ul>
                <div className="mt-2 text-xs text-slate-600">
                  Is yours a different problem? You can still send it.
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Finding log</Label>
            <Textarea
              id="description"
              rows={7}
              maxLength={4000}
              placeholder="Describe the steps, the actual result and the expected result"
              value={form.description}
              onChange={set("description")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="kategori">Category</Label>
            <select
              id="kategori"
              className={fieldCls}
              value={form.kategori}
              onChange={set("kategori")}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {QA_KATEGORI_LABEL[c]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="files">Attachments</Label>
            <label
              htmlFor="files"
              className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-sm text-slate-600 focus-within:ring-2 focus-within:ring-blue-500 hover:border-blue-400 hover:text-blue-700"
            >
              <UploadSimple size={18} className="shrink-0" />
              Add or paste images, or add a PDF (up to {MAX_FILES})
              <input
                id="files"
                type="file"
                multiple
                accept={ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  // Dikosongkan supaya file yang sama bisa dipilih lagi.
                  e.target.value = "";
                  addFiles(picked);
                }}
              />
            </label>
            {files.length > 0 && (
              <ul className="space-y-1.5">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${index}`}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 py-1 pl-3 pr-1 text-sm text-slate-700"
                  >
                    <FileText size={16} className="shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={`Remove ${file.name}`}
                      onClick={() =>
                        setFiles(files.filter((_, i) => i !== index))
                      }
                      className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </form>
        <div className="border-t border-slate-200 px-4 py-3">
          {error && (
            <div role="alert" className="mb-2 text-xs text-red-600">
              {error}
            </div>
          )}
          <SheetFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="portal-report-form"
              disabled={saving}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {saving ? "Saving…" : "Save finding"}
            </Button>
          </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  );
}
