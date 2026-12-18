import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  deleteQaAttachment,
  fetchQaAttachmentObjectUrl,
  fetchQaAttachments,
  uploadQaAttachments,
} from "@/lib/api";
import { compressImages } from "@/lib/compressImage";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Paperclip, Trash } from "@phosphor-icons/react";

const ALLOWED = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
];
const MAX_BYTES = 10 * 1024 * 1024;

export const fileSize = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Files on a paste event. Clipboard screenshots arrive unnamed, so name them. */
export function filesFromPaste(event) {
  return Array.from(event.clipboardData?.files || []).map((file, index) =>
    file.name && file.name !== "image.png"
      ? file
      : new File([file], `pasted-${Date.now()}-${index + 1}.png`, {
          type: file.type || "image/png",
        }),
  );
}

/** Splits files into the ones the backend will take and a reason for the rest. */
function validate(files) {
  const ok = [];
  const problems = [];
  Array.from(files || []).forEach((file) => {
    if (!ALLOWED.includes(file.type))
      problems.push(`${file.name}: tipe tidak didukung (PNG, JPEG, GIF, WEBP, PDF).`);
    else if (file.size > MAX_BYTES) problems.push(`${file.name}: lebih dari 10 MB.`);
    else ok.push(file);
  });
  return { ok, problems };
}

/** Images zoom in a popup, a PDF opens in a new tab, anything else is inert. */
function OpenTarget({ item, onZoom, children }) {
  const base = "flex min-w-0 flex-1 items-center gap-3 text-left";
  if (item.href)
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noreferrer"
        title="Klik untuk membuka PDF"
        data-testid="qa-attachment-open"
        className={`${base} cursor-pointer`}
      >
        {children}
      </a>
    );
  return (
    <button
      type="button"
      disabled={!item.preview}
      onClick={onZoom}
      title={item.preview ? "Klik untuk memperbesar" : undefined}
      data-testid="qa-attachment-open"
      className={`${base} ${item.preview ? "cursor-zoom-in" : "cursor-default"}`}
    >
      {children}
    </button>
  );
}

/**
 * Lampiran of one temuan. With a findingId it talks to the API; without one (a
 * temuan still being typed) it holds files in `pending` until the page saves.
 * Add by picking, dragging, or pasting (Ctrl+V) a screenshot; click a thumbnail
 * to see the image full size.
 */
export default function AttachmentPanel({
  findingId,
  canEdit,
  actorId,
  onChanged,
  pending = [],
  onPendingChange,
  onBusyChange,
}) {
  const [rows, setRows] = useState([]);
  const [previews, setPreviews] = useState({});
  const [docs, setDocs] = useState({});
  const [loading, setLoading] = useState(Boolean(findingId));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [viewing, setViewing] = useState(null);

  useEffect(() => {
    if (!findingId) return undefined;
    let live = true;
    const made = [];
    setLoading(true);
    setProblem("");
    fetchQaAttachments(findingId)
      .then(async (list) => {
        if (!live) return;
        setRows(list);
        const urls = {};
        const pdfs = {};
        for (const row of list) {
          const type = String(row.content_type || "");
          const isImage = type.startsWith("image/");
          if (!isImage && type !== "application/pdf") continue;
          try {
            const url = await fetchQaAttachmentObjectUrl(row.id);
            (isImage ? urls : pdfs)[row.id] = url;
            made.push(url);
          } catch {
            // A thumbnail that will not load is not worth failing the panel for.
          }
        }
        if (live) {
          setPreviews(urls);
          setDocs(pdfs);
        }
      })
      .catch((requestError) => {
        if (live)
          setProblem(
            requestError?.response?.data?.detail || "Lampiran gagal dimuat.",
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [findingId, reloadKey]);

  const pendingPreviews = useMemo(
    () =>
      pending.map((file) =>
        file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      ),
    [pending],
  );
  useEffect(
    () => () => pendingPreviews.forEach((url) => url && URL.revokeObjectURL(url)),
    [pendingPreviews],
  );
  const pendingDocs = useMemo(
    () =>
      pending.map((file) =>
        file.type === "application/pdf" ? URL.createObjectURL(file) : null,
      ),
    [pending],
  );
  useEffect(
    () => () => pendingDocs.forEach((url) => url && URL.revokeObjectURL(url)),
    [pendingDocs],
  );

  // Compressing takes a moment, so read the latest list afterwards, and drop the
  // result if a new temuan's form was closed in the meantime.
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const add = async (files) => {
    if (!files?.length || !canEdit || busy) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      // Compress first, so a very large photo is not turned away by the 10 MB cap.
      const { ok, problems } = validate(await compressImages(files));
      setProblem(problems.join(" "));
      if (!ok.length) return;
      if (!findingId) {
        if (mounted.current) onPendingChange?.([...pendingRef.current, ...ok]);
        return;
      }
      await uploadQaAttachments(findingId, ok, actorId);
      setReloadKey((current) => current + 1);
      onChanged?.();
      toast.success("Lampiran diunggah");
    } catch (requestError) {
      setProblem(requestError?.response?.data?.detail || "Unggah gagal.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const drop = async (attachmentId) => {
    setBusy(true);
    setProblem("");
    try {
      await deleteQaAttachment(attachmentId);
      setReloadKey((current) => current + 1);
      onChanged?.();
    } catch (requestError) {
      setProblem(requestError?.response?.data?.detail || "Hapus lampiran gagal.");
    } finally {
      setBusy(false);
    }
  };

  // Paste works anywhere while the drawer is open, including from inside the Log
  // Temuan textarea. A paste of plain text carries no files and is left alone.
  const addRef = useRef(add);
  addRef.current = add;
  useEffect(() => {
    if (!canEdit) return undefined;
    const onPaste = (event) => {
      const files = filesFromPaste(event);
      if (!files.length) return;
      event.preventDefault();
      addRef.current(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [canEdit]);

  const items = findingId
    ? rows.map((row) => ({
        key: row.id,
        name: row.name,
        size: row.size,
        preview: previews[row.id],
        href: docs[row.id],
        remove: () => drop(row.id),
      }))
    : pending.map((file, index) => ({
        key: `${file.name}-${index}`,
        name: file.name,
        size: file.size,
        preview: pendingPreviews[index],
        href: pendingDocs[index],
        remove: () => onPendingChange?.(pending.filter((_, i) => i !== index)),
      }));

  return (
    <div className="space-y-3" data-testid="qa-attachment-panel">
      {loading ? (
        <p className="text-sm text-slate-400">Memuat lampiran…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">Belum ada lampiran.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.key}
              className="flex items-center gap-3 rounded-lg border border-slate-200 p-2"
            >
              <OpenTarget
                item={item}
                onZoom={() => setViewing(item)}
              >
                {item.preview ? (
                  <img
                    src={item.preview}
                    alt={item.name}
                    className="h-12 w-12 shrink-0 rounded object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-400">
                    <Paperclip size={18} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-slate-800">
                    {item.name}
                  </span>
                  <span className="text-xs text-slate-500">
                    {fileSize(item.size)}
                  </span>
                </span>
              </OpenTarget>
              {canEdit && (
                <button
                  type="button"
                  onClick={item.remove}
                  disabled={busy}
                  aria-label={`Hapus ${item.name}`}
                  className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                >
                  <Trash size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            add(event.dataTransfer.files);
          }}
          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed p-3 text-[13px] ${
            dragging
              ? "border-blue-400 bg-blue-50 text-blue-700"
              : "border-slate-300 text-slate-500 hover:border-blue-300 hover:text-blue-700"
          }`}
        >
          <Paperclip size={18} />
          {busy
            ? findingId
              ? "Mengunggah…"
              : "Memproses gambar…"
            : "Klik, seret, atau tempel (Ctrl+V) screenshot — PNG, JPEG, GIF, WEBP, PDF, maks 10 MB"}
          <input
            type="file"
            multiple
            accept={ALLOWED.join(",")}
            disabled={busy}
            data-testid="qa-lampiran-input"
            onChange={(event) => {
              add(event.target.files);
              event.target.value = "";
            }}
            className="hidden"
          />
        </label>
      )}
      {problem && <p className="text-xs text-red-600">{problem}</p>}

      <Dialog open={Boolean(viewing)} onOpenChange={(next) => !next && setViewing(null)}>
        <DialogContent className="max-h-[92vh] overflow-auto sm:max-w-[90vw]">
          <DialogTitle className="truncate pr-6 text-sm">{viewing?.name}</DialogTitle>
          {viewing?.preview && (
            <img
              src={viewing.preview}
              alt={viewing.name}
              className="mx-auto max-h-[78vh] max-w-full object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
