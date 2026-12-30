import { useEffect, useRef, useState } from "react";
import { FilePdf, Paperclip, SpinnerGap } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

// Baris lampiran di pesan chat, ditulis saat pelapor mengirim file: "📎 nama (#id)".
const FILE_LINE = /^📎 (.+) \(#(\d+)\)$/;

export const fileLine = (attachment) =>
  `📎 ${attachment.name} (#${attachment.id})`;

// Satu cache per fungsi pemuat (tim dan pelapor memakai API berbeda), supaya
// gambar tidak diambil ulang tiap chat dimuat ulang.
const caches = new WeakMap();
function loadCached(loadFile, id) {
  if (!caches.has(loadFile)) caches.set(loadFile, new Map());
  const cache = caches.get(loadFile);
  if (!cache.has(id))
    cache.set(
      id,
      loadFile(id).catch((err) => {
        cache.delete(id);
        throw err;
      }),
    );
  return cache.get(id);
}

function FileItem({ id, name, loadFile }) {
  const pdf = /\.pdf$/i.test(name);
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let alive = true;
    loadCached(loadFile, id)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id, loadFile]);

  const open = () => url && window.open(url, "_blank", "noopener");

  if (pdf || failed || !url)
    return (
      <button
        type="button"
        onClick={open}
        disabled={!url}
        className="my-0.5 flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-default"
      >
        {pdf ? <FilePdf size={14} className="shrink-0 text-red-600" /> : "📎"}
        <span className="truncate">
          {failed ? `${name} (unavailable)` : name}
        </span>
      </button>
    );

  // Gambar diperbesar di popup, sama seperti AttachmentPanel; PDF tetap di tab baru.
  return (
    <>
      <button
        type="button"
        onClick={() => setZoom(true)}
        title="Click to enlarge"
        className="my-0.5 block cursor-zoom-in overflow-hidden rounded-md border border-slate-200"
      >
        <img
          src={url}
          alt={name}
          className="max-h-40 max-w-full object-contain"
        />
      </button>
      <Dialog open={zoom} onOpenChange={setZoom}>
        <DialogContent className="max-h-[92vh] overflow-auto sm:max-w-[90vw]">
          <DialogTitle className="truncate pr-6 text-sm">{name}</DialogTitle>
          <img
            src={url}
            alt={name}
            className="mx-auto max-h-[78vh] max-w-full object-contain"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Tombol 📎 di kotak balas. onAttach(files) dipanggil dengan file yang dipilih;
 * tombol nonaktif sampai selesai. className mengikuti ukuran tombol kirim.
 */
export function AttachButton({ onAttach, accept, className = "" }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    try {
      await onAttach(files);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={pick}
        data-testid="chat-attach-input"
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label={busy ? "Uploading…" : "Attach file"}
        title={busy ? "Uploading…" : "Attach image or PDF"}
        className={`flex shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 ${className}`}
      >
        {busy ? (
          <SpinnerGap size={18} className="animate-spin" />
        ) : (
          <Paperclip size={18} />
        )}
      </button>
    </>
  );
}

/** Isi pesan chat. Tanpa loadFile, baris lampiran tampil sebagai teks biasa. */
export default function ChatBody({ text = "", loadFile }) {
  const lines = (text || "").split("\n");
  if (!loadFile || !lines.some((l) => FILE_LINE.test(l.trim())))
    return (
      <div className="whitespace-pre-wrap break-words text-sm text-slate-900">
        {text}
      </div>
    );
  return (
    <div className="whitespace-pre-wrap break-words text-sm text-slate-900">
      {lines.map((line, i) => {
        const m = line.trim().match(FILE_LINE);
        return m ? (
          <FileItem key={i} id={Number(m[2])} name={m[1]} loadFile={loadFile} />
        ) : (
          <div key={i}>{line || "\u00a0"}</div>
        );
      })}
    </div>
  );
}
