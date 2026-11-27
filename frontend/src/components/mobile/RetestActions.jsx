import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/**
 * The retest answer on a phone: two big buttons for the common case, an optional
 * note (sent as Catatan Retest so the developer knows what is still wrong), and
 * "Pilihan lain" for the two statuses that are not a plain yes or no.
 */
export default function RetestActions({ busy, onRetest }) {
  const [note, setNote] = useState("");
  const [more, setMore] = useState(false);
  const send = (status) => onRetest(status, note);

  return (
    <div className="space-y-3" data-testid="mobile-retest-actions">
      <p className="text-center text-sm font-semibold text-slate-900">
        Sudah dicoba ulang?
      </p>
      <Textarea
        rows={2}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Catatan (opsional) — apa yang masih salah?"
        className="rounded-xl text-sm"
        data-testid="mobile-retest-note"
      />
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="outline"
          className="h-12 border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
          disabled={busy}
          onClick={() => send("NOK")}
        >
          ✕ Masih error
        </Button>
        <Button
          className="h-12 bg-green-600 hover:bg-green-700"
          disabled={busy}
          onClick={() => send("OK")}
        >
          ✓ Sudah beres
        </Button>
      </div>
      <button
        type="button"
        onClick={() => setMore((value) => !value)}
        className="block w-full text-center text-xs font-semibold text-blue-600"
      >
        {more ? "Sembunyikan pilihan lain" : "Pilihan lain"}
      </button>
      {more && (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" disabled={busy} onClick={() => send("Confirm")}>
            Confirm
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => send("Diluar Lingkup")}
          >
            Diluar Lingkup
          </Button>
        </div>
      )}
    </div>
  );
}
