import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Paperclip } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { fileSize, filesFromPaste } from "@/components/AttachmentPanel";
import StatusBadge, {
  formatDate,
  KategoriText,
} from "@/components/external/StatusBadge";
import {
  ACCEPT,
  MAX_FILES,
  sendFilesToChat,
  uploadFiles,
} from "@/components/external/uploadFiles";
import { envLabel, QA_KATEGORI_LABEL } from "@/lib/constants";
import {
  addExternalNote,
  fetchExternalAttachments,
  fetchExternalAttachmentUrl,
  fetchExternalFinding,
  retestExternalFinding,
  updateExternalFinding,
} from "@/lib/externalApi";
import { splitLog } from "@/components/LogMessages";
import ChatThread from "@/components/ChatThread";
import DrawerTabs from "@/components/DrawerTabs";

const SECTIONS = [
  ["description", "Description"],
  ["steps_to_reproduce", "Steps to reproduce"],
  ["expected_result", "Expected result"],
  ["actual_result", "Actual result"],
];

const STEPS = ["Reported", "In fix", "Ready to retest", "Closed"];

// summary: baris dari daftar, ditampilkan sambil menunggu detail dari API.
export default function PortalFindingDrawer({
  findingId,
  summary,
  projects,
  onSaved,
  onClose,
}) {
  const [editing, setEditing] = useState(false);
  const [detail, setDetail] = useState(null);
  const finding = detail || summary;
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const [filesError, setFilesError] = useState(false);
  const [filesReady, setFilesReady] = useState(false);
  const [reload, setReload] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState("detail");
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

  // The chat box sends the reporter's Additional info. True once saved, so the box clears.
  const sendNote = async (_finding, text) => {
    try {
      setDetail(await addExternalNote(findingId, text));
      toast.success("Information added");
      return true;
    } catch (err) {
      const message = err?.response?.data?.detail;
      toast.error(
        typeof message === "string" ? message : "Could not send. Try again.",
      );
      return false;
    }
  };

  // 📎 di chat: file jadi lampiran temuan dan tampil di percakapan.
  const attachToChat = async (files) => {
    const { detail: next, failed } = await sendFilesToChat(
      findingId,
      files,
    ).catch(() => ({
      detail: null,
      failed: [{ name: "", message: "Could not send." }],
    }));
    failed.forEach((f) =>
      toast.error(f.name || "Upload", { description: f.message }),
    );
    if (next) {
      setDetail(next);
      setReload((n) => n + 1);
    }
  };

  const onPaste = (e) => {
    const pasted = filesFromPaste(e);
    if (!pasted.length) return;
    e.preventDefault();
    addFiles(pasted);
  };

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
        {finding && detail && (
          <DrawerTabs
            tab={tab}
            onChange={setTab}
            count={splitLog(detail.description).messages.length}
          />
        )}
        {finding && (
          <div
            className={`min-h-0 flex-1 p-4 text-sm ${
              tab === "messages" ? "flex flex-col" : "overflow-y-auto"
            }`}
          >
            <div className={tab === "detail" ? "space-y-5" : "hidden"}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                <StatusBadge status={finding.status} />
                <span>{envLabel(finding.environment)}</span>
                <KategoriText kategori={finding.kategori} />
                <span className="text-slate-500">
                  Reported {formatDate(finding.found_at)}
                </span>
              </div>

              <Progress status={finding.status} />

              {detail?.status === "Ready to retest" && !editing && (
                <RetestBox
                  findingId={findingId}
                  onDone={(updated) => {
                    setDetail(updated);
                    onSaved();
                  }}
                />
              )}

              {!detail && !error && (
                <div className="animate-pulse space-y-2" aria-label="Loading">
                  <div className="h-3 w-20 rounded bg-slate-200" />
                  <div className="h-4 w-2/3 rounded bg-slate-200" />
                </div>
              )}

              {editing ? (
                <EditReport
                  detail={detail}
                  uatActive={
                    projects.find((p) => p.id === detail.project_id)?.uat_active
                  }
                  onCancel={() => setEditing(false)}
                  onSaved={(updated) => {
                    setDetail(updated);
                    setEditing(false);
                    onSaved();
                  }}
                />
              ) : (
                <>
                  {detail?.status === "Open" && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing(true)}
                      >
                        Edit report
                      </Button>
                    </div>
                  )}
                  {SECTIONS.map(
                    ([key, label]) =>
                      finding[key] && (
                        <div key={key}>
                          <div className="text-xs font-medium text-slate-500">
                            {label}
                          </div>
                          {key === "description" ? (
                            <LogText text={finding[key]} />
                          ) : (
                            <div className="mt-1 whitespace-pre-wrap break-words text-slate-800">
                              {finding[key]}
                            </div>
                          )}
                        </div>
                      ),
                  )}
                </>
              )}

              {filesReady && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-500">
                    Attachments ({files.length}/{MAX_FILES})
                  </div>
                  {files.length === 0 && !filesError && (
                    <div className="text-xs text-slate-500">
                      No attachments yet.
                    </div>
                  )}
                  {filesError && (
                    <div className="text-xs text-red-600">
                      Could not load the attachments.
                    </div>
                  )}
                  {files.length > 0 && (
                    <ul className="space-y-2">
                      {files.map((a) => (
                        <li key={a.id}>
                          <AttachmentRow file={a} onView={setViewing} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {!closed && files.length < MAX_FILES && (
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        addFiles(Array.from(e.dataTransfer.files));
                      }}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed p-3 text-[13px] focus-within:ring-2 focus-within:ring-blue-500 ${
                        dragging
                          ? "border-blue-400 bg-blue-50 text-blue-700"
                          : "border-slate-300 text-slate-500 hover:border-blue-300 hover:text-blue-700"
                      }`}
                      data-testid="portal-add-files"
                    >
                      <Paperclip size={18} className="shrink-0" />
                      {uploading
                        ? "Uploading…"
                        : "Click, drag, or paste (Ctrl+V) a screenshot — PNG, JPEG, GIF, WEBP, PDF, max 10 MB"}
                      <input
                        type="file"
                        multiple
                        accept={ACCEPT}
                        disabled={!canAdd}
                        className="sr-only"
                        aria-label="Add files"
                        onChange={(e) => {
                          const picked = Array.from(e.target.files || []);
                          e.target.value = "";
                          addFiles(picked);
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            <div
              className={
                tab === "messages" ? "flex min-h-0 flex-1 flex-col" : "hidden"
              }
            >
              <ChatThread
                viewer="reporter"
                messages={detail ? splitLog(detail.description).messages : []}
                finding={detail}
                onAsk={detail && !closed && !editing ? sendNote : undefined}
                onAttach={
                  detail && !closed && !editing ? attachToChat : undefined
                }
                loadFile={fetchExternalAttachmentUrl}
                placeholder="Add details or answer the team… (Enter to send, Shift+Enter for a new line)"
                ariaLabel="Additional info"
              />
            </div>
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

// Gambar dibuka di popup, PDF di tab baru.
function AttachmentRow({ file, onView }) {
  const isImage = file.content_type?.startsWith("image/");
  const cls =
    "flex w-full items-center gap-3 rounded-lg border border-slate-200 p-2 text-left";
  const content = (
    <>
      {isImage && file.url ? (
        <img
          src={file.url}
          alt={file.name}
          className="h-12 w-12 shrink-0 rounded object-cover"
        />
      ) : (
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-400 ${
            file.url || file.failed ? "" : "animate-pulse"
          }`}
        >
          <Paperclip size={18} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-slate-800">
          {file.name}
        </span>
        <span
          className={`text-xs ${file.failed ? "text-red-600" : "text-slate-500"}`}
        >
          {file.failed ? "Could not load" : fileSize(file.size)}
        </span>
      </span>
    </>
  );
  if (!isImage && file.url)
    return (
      <a
        href={file.url}
        target="_blank"
        rel="noreferrer"
        className={`${cls} hover:border-blue-400`}
      >
        {content}
      </a>
    );
  return (
    <button
      type="button"
      disabled={!file.url}
      onClick={() => onView(file)}
      className={`${cls} enabled:cursor-zoom-in enabled:hover:border-blue-400`}
    >
      {content}
    </button>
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

// Tulisan asli tampil biasa; pesan sesudahnya jadi daftar ringkas.
function LogText({ text }) {
  const { original } = splitLog(text);
  return (
    <div className="mt-1 space-y-2">
      {original && (
        <div className="whitespace-pre-wrap break-words text-slate-800">
          {original}
        </div>
      )}
    </div>
  );
}

// Pelapor menentukan sendiri apakah perbaikannya sudah benar.
function RetestBox({ findingId, onDone }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);

  const send = async (result) => {
    setSending(true);
    try {
      const updated = await retestExternalFinding(findingId, {
        result,
        note: reason.trim() || undefined,
      });
      toast.success(
        result === "accept" ? "Report closed" : "Sent back to the team",
      );
      onDone(updated);
    } catch (err) {
      const message = err?.response?.data?.detail;
      toast.error(
        typeof message === "string" ? message : "Could not send. Try again.",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="rounded-lg border border-blue-200 bg-blue-50 p-3"
      data-testid="portal-retest"
    >
      <div className="font-semibold text-slate-900">Please check the fix</div>
      {rejecting ? (
        <>
          <Textarea
            className="mt-2 bg-white"
            rows={3}
            maxLength={1000}
            placeholder="What is still wrong?"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sending}
              onClick={() => setRejecting(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={sending || !reason.trim()}
              onClick={() => send("reject")}
            >
              Send rejection
            </Button>
          </div>
        </>
      ) : (
        <div className="mt-2 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sending}
            onClick={() => setRejecting(true)}
          >
            Reject
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={sending}
            onClick={() => send("accept")}
          >
            Accept
          </Button>
        </div>
      )}
    </div>
  );
}

const selectCls =
  "mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800";

function EditReport({ detail, uatActive, onCancel, onSaved }) {
  const [form, setForm] = useState({
    title: detail.title,
    description: splitLog(detail.description).original,
    kategori: detail.kategori || "Minor",
    environment: detail.environment,
  });
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.description.trim()) {
      toast.error("Menu and Finding log are required.");
      return;
    }
    setSaving(true);
    try {
      // Category hanya dikirim kalau diganti, supaya pilihan tim tidak tertimpa.
      const { kategori, ...rest } = form;
      const updated = await updateExternalFinding(detail.id, {
        ...rest,
        ...(kategori !== (detail.kategori || "Minor") && { kategori }),
      });
      toast.success("Report updated");
      onSaved(updated);
    } catch (err) {
      const message = err?.response?.data?.detail;
      toast.error(
        typeof message === "string" ? message : "Could not save. Try again.",
      );
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={save}
      className="space-y-3"
      data-testid="portal-edit-report"
    >
      <label className="block text-xs font-medium text-slate-500">
        Menu
        <Input
          className="mt-1 text-slate-800"
          maxLength={240}
          value={form.title}
          onChange={set("title")}
        />
      </label>
      <label className="block text-xs font-medium text-slate-500">
        Finding log
        <Textarea
          className="mt-1 text-slate-800"
          rows={6}
          maxLength={4000}
          value={form.description}
          onChange={set("description")}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-slate-500">
          Category
          <select
            className={selectCls}
            value={form.kategori}
            onChange={set("kategori")}
          >
            {["Fatal", "Mayor", "Minor", "Kosmetik", "Usulan", "Data"].map(
              (c) => (
                <option key={c} value={c}>
                  {QA_KATEGORI_LABEL[c]}
                </option>
              ),
            )}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-500">
          Environment
          <select
            className={selectCls}
            value={form.environment}
            onChange={set("environment")}
          >
            <option value="Production">Production</option>
            {(uatActive || detail.environment === "Testing") && (
              <option value="Testing">UAT</option>
            )}
          </select>
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
