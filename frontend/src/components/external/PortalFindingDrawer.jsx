import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, FileText, UploadSimple } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { filesFromPaste } from "@/components/AttachmentPanel";
import StatusBadge, {
  formatDate,
  KategoriText,
} from "@/components/external/StatusBadge";
import {
  ACCEPT,
  MAX_FILES,
  uploadFiles,
} from "@/components/external/uploadFiles";
import { envLabel } from "@/lib/constants";
import {
  addExternalNote,
  fetchExternalAttachments,
  fetchExternalAttachmentUrl,
  fetchExternalFinding,
} from "@/lib/externalApi";

const SECTIONS = [
  ["description", "Description"],
  ["steps_to_reproduce", "Steps to reproduce"],
  ["expected_result", "Expected result"],
  ["actual_result", "Actual result"],
];

const STEPS = ["Reported", "In fix", "Ready to retest", "Closed"];

// summary: baris dari daftar, ditampilkan sambil menunggu detail dari API.
export default function PortalFindingDrawer({ findingId, summary, onClose }) {
  const [detail, setDetail] = useState(null);
  const finding = detail || summary;
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const [filesError, setFilesError] = useState(false);
  const [filesReady, setFilesReady] = useState(false);
  const [reload, setReload] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState(null);
  const inputRef = useRef(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  // Laporan yang sudah ditutup tidak bisa ditambah teks maupun file.
  const closed = finding?.status === "Closed";

  useEffect(() => {
    let cancelled = false;
    fetchExternalFinding(findingId)
      .then((data) => !cancelled && setDetail(data))
      .catch(() => !cancelled && setError("Could not load this finding."));
    return () => {
      cancelled = true;
    };
  }, [findingId]);

  // Terpisah dari detail, supaya lampiran yang gagal tidak menutupi temuannya.
  useEffect(() => {
    let cancelled = false;
    const urls = [];
    // Tiap file tampil begitu selesai; yang gagal tidak menahan yang lain.
    const loadFile = async (id) => {
      let patch;
      try {
        const url = await fetchExternalAttachmentUrl(id);
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        urls.push(url);
        patch = { url };
      } catch {
        patch = { failed: true };
      }
      if (!cancelled)
        setFiles((current) =>
          current.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        );
    };
    fetchExternalAttachments(findingId)
      .then((list) => {
        if (cancelled) return;
        setFiles(list);
        setFilesError(false);
        list.forEach((a) => loadFile(a.id));
      })
      .catch(() => !cancelled && setFilesError(true))
      .finally(() => !cancelled && setFilesReady(true));
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [findingId, reload]);

  const canAdd =
    !closed && filesReady && !uploading && files.length < MAX_FILES;

  const addFiles = async (picked) => {
    if (!canAdd || !picked.length) return;
    const room = MAX_FILES - files.length;
    if (picked.length > room)
      toast.warning(`Up to ${MAX_FILES} files per report.`);
    const accepted = picked.slice(0, room);
    setUploading(true);
    const failed = await uploadFiles(findingId, accepted);
    setUploading(false);
    if (failed.length < accepted.length) {
      toast.success("Attachments added");
      setReload((n) => n + 1);
    }
    failed.forEach((f) => toast.error(f.name, { description: f.message }));
  };

  const sendNote = async (e) => {
    e.preventDefault();
    if (!note.trim() || sending) return;
    setSending(true);
    try {
      setDetail(await addExternalNote(findingId, note.trim()));
      setNote("");
      toast.success("Information added");
    } catch (err) {
      const message = err?.response?.data?.detail;
      toast.error(
        typeof message === "string" ? message : "Could not send. Try again.",
      );
    } finally {
      setSending(false);
    }
  };

  const onPaste = (e) => {
    const pasted = filesFromPaste(e);
    if (!pasted.length) return;
    e.preventDefault();
    addFiles(pasted);
  };

  const images = files.filter((a) => a.content_type?.startsWith("image/"));
  const documents = files.filter((a) => !a.content_type?.startsWith("image/"));

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-[560px]"
        onPaste={onPaste}
        data-testid="portal-finding-drawer"
      >
        <SheetHeader className="border-b border-slate-200 px-4 py-3 text-left">
          <SheetDescription className="break-words pr-8 text-xs text-slate-500">
            {finding
              ? `${finding.bug_ref} · ${finding.project_name}`
              : "Your report"}
          </SheetDescription>
          <SheetTitle className="break-words pr-8 text-lg font-semibold leading-snug text-slate-900">
            {finding ? finding.title : "Finding"}
          </SheetTitle>
        </SheetHeader>
        {error && <div className="p-4 text-sm text-red-600">{error}</div>}
        {!finding && !error && (
          <div className="p-4 text-sm text-slate-400">Loading…</div>
        )}
        {finding && (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <StatusBadge status={finding.status} />
              <span>{envLabel(finding.environment)}</span>
              <KategoriText kategori={finding.kategori} />
              <span className="text-slate-500">
                Reported {formatDate(finding.found_at)}
              </span>
            </div>

            <Progress status={finding.status} />

            {!detail && !error && (
              <div className="animate-pulse space-y-2" aria-label="Loading">
                <div className="h-3 w-20 rounded bg-slate-200" />
                <div className="h-4 w-2/3 rounded bg-slate-200" />
              </div>
            )}

            {SECTIONS.map(
              ([key, label]) =>
                finding[key] && (
                  <div key={key}>
                    <div className="text-xs font-medium text-slate-500">
                      {label}
                    </div>
                    <div className="mt-1 whitespace-pre-wrap break-words text-slate-800">
                      {finding[key]}
                    </div>
                  </div>
                ),
            )}

            {detail && !closed && (
              <form onSubmit={sendNote}>
                <label
                  htmlFor="portal-note"
                  className="text-xs font-medium text-slate-500"
                >
                  Additional info
                </label>
                <Textarea
                  id="portal-note"
                  rows={3}
                  maxLength={1000}
                  className="mt-1"
                  placeholder="Add details that help us understand the problem"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="mt-2 flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!note.trim() || sending}
                  >
                    {sending ? "Sending…" : "Send"}
                  </Button>
                </div>
              </form>
            )}

            {filesReady && (
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs font-medium text-slate-500">
                    Attachments ({files.length}/{MAX_FILES})
                  </div>
                  {!closed && files.length < MAX_FILES && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canAdd}
                      onClick={() => inputRef.current?.click()}
                      data-testid="portal-add-files"
                    >
                      <UploadSimple size={16} className="mr-1.5" />
                      {uploading ? "Uploading…" : "Add files"}
                    </Button>
                  )}
                  <input
                    ref={inputRef}
                    type="file"
                    multiple
                    accept={ACCEPT}
                    className="hidden"
                    aria-label="Add files"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      e.target.value = "";
                      addFiles(picked);
                    }}
                  />
                </div>
                {files.length === 0 && !filesError && (
                  <div className="mt-1 text-xs text-slate-500">
                    {closed
                      ? "No attachments."
                      : "No attachments yet. You can also paste a screenshot here."}
                  </div>
                )}
                {filesError && (
                  <div className="mt-1 text-xs text-red-600">
                    Could not load the attachments.
                  </div>
                )}
                {images.length > 0 && (
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {images.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        disabled={!a.url}
                        onClick={() => setViewing(a)}
                        title={a.name}
                        className="block overflow-hidden rounded-lg border border-slate-200 enabled:cursor-zoom-in enabled:hover:border-blue-400"
                      >
                        {a.url ? (
                          <img
                            src={a.url}
                            alt={a.name}
                            className="aspect-[4/3] w-full object-cover"
                          />
                        ) : (
                          <span
                            className={`flex aspect-[4/3] w-full items-center justify-center bg-slate-200 px-2 text-center text-xs text-slate-600 ${
                              a.failed ? "" : "animate-pulse"
                            }`}
                          >
                            {a.failed && "Could not load"}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                {documents.map((a) => (
                  <a
                    key={a.id}
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-slate-700 hover:border-blue-400"
                  >
                    <FileText size={18} className="shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1 truncate">{a.name}</span>
                    {!a.url && (
                      <span className="shrink-0 text-xs text-slate-500">
                        {a.failed ? "Could not load" : "Loading…"}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        <Dialog
          open={!!viewing}
          onOpenChange={(open) => !open && setViewing(null)}
        >
          <DialogContent
            className="max-h-[92vh] overflow-auto sm:max-w-[90vw]"
            aria-describedby={undefined}
          >
            <DialogTitle className="truncate pr-6 text-sm">
              {viewing?.name}
            </DialogTitle>
            {viewing && (
              <img
                src={viewing.url}
                alt={viewing.name}
                className="mx-auto max-h-[78vh] max-w-full object-contain"
              />
            )}
          </DialogContent>
        </Dialog>
      </SheetContent>
    </Sheet>
  );
}

function Progress({ status }) {
  const reopened = status === "Reopened";
  const current = Math.max(0, STEPS.indexOf(status));
  const steps = reopened ? ["Reopened", ...STEPS.slice(1)] : STEPS;
  return (
    <ol className="grid grid-cols-4" aria-label="Progress">
      {steps.map((step, i) => {
        const done = i < current || status === "Closed";
        const active = i === current && !done;
        const dot = done
          ? "bg-emerald-500 text-white"
          : active
            ? reopened
              ? "bg-red-500"
              : "bg-blue-600"
            : "bg-slate-200";
        return (
          <li
            key={step}
            aria-current={i === current ? "step" : undefined}
            className="relative flex flex-col items-center text-center"
          >
            {i > 0 && (
              <span
                className={`absolute right-1/2 top-2 h-0.5 w-full ${
                  i <= current ? "bg-emerald-500" : "bg-slate-200"
                }`}
              />
            )}
            <span
              className={`relative z-10 flex h-[18px] w-[18px] items-center justify-center rounded-full ring-4 ring-background ${dot}`}
            >
              {done && <Check size={11} weight="bold" />}
            </span>
            <span
              className={`mt-1.5 text-xs ${
                active
                  ? reopened
                    ? "font-medium text-red-700"
                    : "font-medium text-blue-700"
                  : done
                    ? "text-slate-700"
                    : "text-slate-400"
              }`}
            >
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
