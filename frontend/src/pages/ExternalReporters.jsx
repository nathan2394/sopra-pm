import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import {
  fetchExternalUsers,
  fetchProjects,
  fetchProjectExternalMembers,
  saveProjectExternalMembers,
  unlinkExternalTelegram,
} from "@/lib/api";
import { isAdminRole } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const errorText = (e, fallback) => e?.response?.data?.detail || fallback;

function TelegramBadge({ linked }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        linked
          ? "bg-emerald-50 text-emerald-700"
          : "bg-slate-100 text-slate-500"
      }`}
    >
      {linked ? "Terhubung" : "Belum"}
    </span>
  );
}

export default function ExternalReporters() {
  const { user } = useAuth();
  const allowed = isAdminRole(user?.role);
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [membership, setMembership] = useState({}); // userId -> [projectId]
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [selected, setSelected] = useState(null);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [userRows, projectRows] = await Promise.all([
        fetchExternalUsers(),
        fetchProjects(),
      ]);
      setUsers(userRows);
      setProjects(projectRows);
      setMembership(
        Object.fromEntries(userRows.map((u) => [u.id, u.project_ids || []])),
      );
      setError("");
    } catch (e) {
      setError(errorText(e, "Data tidak bisa dimuat."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allowed) load();
  }, [allowed]);

  if (!allowed) return <Navigate to="/" replace />;

  const openUser = (u) => {
    setSelected(u);
    setPicked(membership[u.id] || []);
  };

  const save = async () => {
    const before = membership[selected.id] || [];
    const changed = projects.filter(
      (p) => before.includes(p.id) !== picked.includes(p.id),
    );
    setBusy(true);
    const failed = [];
    for (const p of changed) {
      try {
        // Ambil daftar terbaru dulu, supaya akun lain tidak ikut tertimpa.
        const fresh = await fetchProjectExternalMembers(p.id);
        const ids = fresh.map((m) => m.id).filter((id) => id !== selected.id);
        if (picked.includes(p.id)) ids.push(selected.id);
        await saveProjectExternalMembers(p.id, ids);
      } catch {
        failed.push(p.name);
      }
    }
    await load();
    setBusy(false);
    if (failed.length) toast.error(`Gagal menyimpan: ${failed.join(", ")}`);
    else {
      toast.success("Proyek tersimpan");
      setSelected(null);
    }
  };

  const unlink = async () => {
    if (
      !window.confirm(
        `Lepas Telegram milik ${selected.name}? Berlaku untuk semua proyek.`,
      )
    )
      return;
    setBusy(true);
    try {
      await unlinkExternalTelegram(selected.id);
      toast.success("Tautan Telegram dilepas");
      setSelected((current) => ({ ...current, telegram_linked: false }));
      await load();
    } catch (e) {
      toast.error(errorText(e, "Gagal melepas tautan"));
    } finally {
      setBusy(false);
    }
  };

  const query = search.trim().toLowerCase();
  const rows = users.filter(
    (u) =>
      (!query || `${u.name} ${u.email}`.toLowerCase().includes(query)) &&
      (!onlyEmpty || !membership[u.id]?.length),
  );

  return (
    <div className="space-y-4" data-testid="external-page">
      <p className="text-sm text-slate-600">
        Akun yang boleh melapor lewat Telegram, dan proyek yang bisa mereka
        pilih.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama atau email"
          className="max-w-xs bg-white"
        />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={onlyEmpty}
            onChange={(e) => setOnlyEmpty(e.target.checked)}
            className="h-4 w-4 accent-blue-600"
          />
          Belum punya proyek
        </label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 ">
            <tr>
              <th className="px-4 py-3">Nama</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Telegram</th>
              <th className="px-4 py-3">Proyek</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr
                key={u.id}
                onClick={() => openUser(u)}
                className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50"
              >
                <td className="px-4 py-3 font-semibold text-slate-900">
                  {u.name}
                </td>
                <td className="px-4 py-3 text-slate-600">{u.email}</td>
                <td className="px-4 py-3">
                  <TelegramBadge linked={u.telegram_linked} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {membership[u.id]?.length ? (
                      projects
                        .filter((p) => membership[u.id].includes(p.id))
                        .map((p) => (
                          <span
                            key={p.id}
                            className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
                          >
                            {p.code || p.name}
                          </span>
                        ))
                    ) : (
                      <span className="text-xs text-slate-400">Belum ada</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-4 text-sm text-slate-500">
            {loading ? "Memuat…" : "Tidak ada akun."}
          </p>
        )}
      </div>

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(next) => !next && !busy && setSelected(null)}
      >
        <SheetContent side="right" className="flex flex-col sm:max-w-md">
          {selected && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle>{selected.name}</SheetTitle>
                <SheetDescription>{selected.email}</SheetDescription>
              </SheetHeader>

              <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm">
                <span className="flex items-center gap-2">
                  Telegram <TelegramBadge linked={selected.telegram_linked} />
                </span>
                {selected.telegram_linked && (
                  <button
                    type="button"
                    onClick={unlink}
                    disabled={busy}
                    className="text-xs font-semibold text-red-600"
                  >
                    Lepas Telegram
                  </button>
                )}
              </div>

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Proyek yang bisa dilaporkan
                </div>
                {projects.map((p) => (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={picked.includes(p.id)}
                      onChange={(e) =>
                        setPicked((ids) =>
                          e.target.checked
                            ? [...ids, p.id]
                            : ids.filter((id) => id !== p.id),
                        )
                      }
                      className="h-4 w-4 accent-blue-600"
                    />
                    {p.name}
                  </label>
                ))}
              </div>

              <Button onClick={save} disabled={busy}>
                {busy ? "Menyimpan…" : "Simpan"}
              </Button>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
