import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Bug,
  CaretRight,
  DownloadSimple,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  TelegramLogo,
  Trash,
  Users,
} from "@phosphor-icons/react";
import {
  deleteExternalUser,
  fetchExternalUsers,
  fetchProjects,
  fetchProjectExternalMembers,
  saveProjectExternalMembers,
  unlinkExternalTelegram,
  updateExternalUser,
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import AddReporterDialog from "@/components/external/AddReporterDialog";
import KpiCell from "@/components/KpiCell";
import TablePager, { usePagination } from "@/components/TablePager";
import { dateOf } from "@/components/qa/ProjectSummaryDialog";

const ALL = "all";
const DAY = 24 * 60 * 60 * 1000;
const SEGMENTS = [
  ["all", "All"],
  ["linked", "Linked"],
  ["unlinked", "Not linked"],
  ["no-project", "No project"],
];
const SORTS = [
  ["name", "Sort: Name"],
  ["reports", "Sort: Most reports"],
  ["latest", "Sort: Latest report"],
  ["open", "Sort: Most open"],
];

const errorText = (e, fallback) => e?.response?.data?.detail || fallback;

// Backend mengirim waktu UTC tanpa zona; tandai Z supaya tidak dibaca sebagai WIB.
const asDate = (iso) => {
  if (!iso) return null;
  const date = new Date(/[Zz]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const relative = (date) => {
  const days = Math.floor((Date.now() - date.getTime()) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months > 1 ? "s" : ""} ago`;
  const years = Math.floor(months / 12);
  return `${years} year${years > 1 ? "s" : ""} ago`;
};

const initialsOf = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "?";

function Initials({ name, size = "h-8 w-8 text-xs" }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-blue-50 font-semibold text-blue-700 ${size}`}
    >
      {initialsOf(name)}
    </span>
  );
}

function TelegramBadge({ linked }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        linked
          ? "bg-emerald-50 text-emerald-700"
          : "bg-slate-100 text-slate-500"
      }`}
    >
      <TelegramLogo size={12} weight={linked ? "fill" : "regular"} />
      {linked ? "Linked" : "Not linked"}
    </span>
  );
}

function ProjectChips({ ids, projectMap, max = 3 }) {
  const list = ids.map((id) => projectMap.get(id)).filter(Boolean);
  if (!list.length)
    return (
      <span className="rounded bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-600">
        No project
      </span>
    );
  const shown = list.slice(0, max);
  const rest = list.length - shown.length;
  return (
    <div
      className="flex flex-wrap gap-1"
      title={list.map((p) => p.name).join(", ")}
    >
      {shown.map((p) => (
        <span
          key={p.id}
          className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
        >
          {p.code || p.name}
        </span>
      ))}
      {rest > 0 && (
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
          +{rest}
        </span>
      )}
    </div>
  );
}

function LastReport({ iso }) {
  const date = asDate(iso);
  if (!date) return <span className="text-slate-400">Never</span>;
  return (
    <>
      <div className="text-slate-700">{dateOf(date)}</div>
      <div className="text-xs text-slate-400">{relative(date)}</div>
    </>
  );
}

function AcctField({ label, hint, children }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

function Stat({ label, children }) {
  return (
    <div className="min-w-0 flex-1 px-3 py-2">
      <div className="text-[11px] font-medium uppercase text-slate-400">
        {label}
      </div>
      <div className="mt-0.5 truncate text-sm font-semibold text-slate-900">
        {children}
      </div>
    </div>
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
  const [segment, setSegment] = useState("all");
  const [projectFilter, setProjectFilter] = useState(ALL);
  const [sort, setSort] = useState("name");
  const [selected, setSelected] = useState(null);
  const [picked, setPicked] = useState([]);
  const [projectSearch, setProjectSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [acct, setAcct] = useState({ name: "", email: "", password: "" });
  const [editingAcct, setEditingAcct] = useState(false);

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
      setError(errorText(e, "Couldn't load reporters."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allowed) load();
  }, [allowed]);

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );
  const projectsOf = (u) => membership[u.id] || [];

  const stats = useMemo(() => {
    const monthAgo = Date.now() - 30 * DAY;
    const linked = users.filter((u) => u.telegram_linked).length;
    return {
      total: users.length,
      active: users.filter(
        (u) => (asDate(u.last_report_at)?.getTime() || 0) >= monthAgo,
      ).length,
      linked,
      unlinked: users.length - linked,
      noProject: users.filter((u) => !(membership[u.id] || []).length).length,
      reports: users.reduce((n, u) => n + (u.report_count || 0), 0),
      open: users.reduce((n, u) => n + (u.open_count || 0), 0),
    };
  }, [users, membership]);

  const segmentCount = {
    all: stats.total,
    linked: stats.linked,
    unlinked: stats.unlinked,
    "no-project": stats.noProject,
  };

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const byName = (a, b) => a.name.localeCompare(b.name);
    const time = (u) => asDate(u.last_report_at)?.getTime() || 0;
    return users
      .filter((u) => {
        const ids = membership[u.id] || [];
        if (query && !`${u.name} ${u.email}`.toLowerCase().includes(query))
          return false;
        if (projectFilter !== ALL && !ids.includes(Number(projectFilter)))
          return false;
        if (segment === "linked") return u.telegram_linked;
        if (segment === "unlinked") return !u.telegram_linked;
        if (segment === "no-project") return !ids.length;
        return true;
      })
      .sort((a, b) => {
        if (sort === "reports")
          return (b.report_count || 0) - (a.report_count || 0) || byName(a, b);
        if (sort === "open")
          return (b.open_count || 0) - (a.open_count || 0) || byName(a, b);
        if (sort === "latest") return time(b) - time(a) || byName(a, b);
        return byName(a, b);
      });
  }, [users, membership, search, segment, projectFilter, sort]);

  const pager = usePagination(
    rows,
    `${search}|${segment}|${projectFilter}|${sort}`,
  );

  const activeProjects = useMemo(
    () =>
      projects
        .filter((p) => p.status !== "Archived")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [projects],
  );

  // Form akun diisi ulang setiap panel dibuka untuk akun lain.
  useEffect(() => {
    if (selected)
      setAcct({ name: selected.name, email: selected.email, password: "" });
    setEditingAcct(false);
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!allowed) return <Navigate to="/" replace />;

  const openUser = (u) => {
    setSelected(u);
    setPicked(membership[u.id] || []);
    setProjectSearch("");
  };

  const acctDirty =
    Boolean(selected) &&
    (acct.name.trim() !== selected.name ||
      acct.email.trim().toLowerCase() !== selected.email ||
      acct.password !== "");

  const save = async () => {
    const before = membership[selected.id] || [];
    const changed = projects.filter(
      (p) => before.includes(p.id) !== picked.includes(p.id),
    );
    setBusy(true);
    if (acctDirty) {
      const payload = {};
      if (acct.name.trim() !== selected.name) payload.name = acct.name.trim();
      if (acct.email.trim().toLowerCase() !== selected.email)
        payload.email = acct.email.trim();
      if (acct.password) payload.password = acct.password;
      try {
        const updated = await updateExternalUser(selected.id, payload);
        setSelected((current) => ({
          ...current,
          name: updated.name,
          email: updated.email,
        }));
        setAcct({ name: updated.name, email: updated.email, password: "" });
      } catch (e) {
        // Proyek tidak disimpan bila akun gagal, supaya admin bisa memperbaiki isian dulu.
        toast.error(errorText(e, "Couldn't save the account"));
        setBusy(false);
        return;
      }
    }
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
    if (failed.length) toast.error(`Couldn't save: ${failed.join(", ")}`);
    else {
      toast.success("Changes saved");
      setSelected(null);
    }
  };

  const unlink = async () => {
    if (
      !window.confirm(
        `Unlink Telegram for ${selected.name}? This applies to every project.`,
      )
    )
      return;
    setBusy(true);
    try {
      await unlinkExternalTelegram(selected.id);
      toast.success("Telegram unlinked");
      setSelected((current) => ({ ...current, telegram_linked: false }));
      await load();
    } catch (e) {
      toast.error(errorText(e, "Couldn't unlink Telegram"));
    } finally {
      setBusy(false);
    }
  };

  const removeAccount = async () => {
    if (
      !window.confirm(
        `Delete ${selected.name}? The account and its project access are removed. This cannot be undone.`,
      )
    )
      return;
    setBusy(true);
    try {
      await deleteExternalUser(selected.id);
      toast.success("Account deleted");
      setSelected(null);
      await load();
    } catch (e) {
      toast.error(errorText(e, "Couldn't delete the account"));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const cell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const columns = [
      "Name",
      "Email",
      "Telegram",
      "Projects",
      "Reports",
      "Open",
      "Last report",
    ];
    const lines = rows.map((u) =>
      [
        u.name,
        u.email,
        u.telegram_linked ? "Linked" : "Not linked",
        projectsOf(u)
          .map((id) => projectMap.get(id)?.name)
          .filter(Boolean)
          .join("; "),
        u.report_count || 0,
        u.open_count || 0,
        dateOf(asDate(u.last_report_at)) || "",
      ]
        .map(cell)
        .join(","),
    );
    const csv = [columns.map(cell).join(","), ...lines].join("\r\n");
    const url = URL.createObjectURL(
      new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "external-reporters.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  // Proyek arsip tetap tampil di sheet kalau sudah dipilih, supaya bisa dilepas.
  const sheetProjects = projects
    .filter((p) => p.status !== "Archived" || picked.includes(p.id))
    .filter((p) =>
      `${p.name} ${p.code || ""}`
        .toLowerCase()
        .includes(projectSearch.trim().toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const filtered = search || segment !== "all" || projectFilter !== ALL;

  return (
    <div className="space-y-5" data-testid="external-page">
      <section className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold leading-8 text-slate-900">
            External Reporters
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Accounts that report bugs through Telegram, and the projects they
            can report to.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={exportCsv}
            disabled={!rows.length}
            data-testid="external-export"
          >
            <DownloadSimple size={16} />
            Export
          </Button>
          <Button onClick={() => setAdding(true)} data-testid="external-add">
            <Plus size={16} weight="bold" />
            Add User
          </Button>
        </div>
      </section>

      <section
        className="grid grid-cols-2 gap-y-4 lg:grid-cols-3 lg:divide-x lg:divide-slate-200"
        data-testid="external-kpi-strip"
      >
        <KpiCell
          label="Reporters"
          className="pl-0"
          icon={<Users size={16} />}
          iconClass="bg-blue-50 text-blue-600"
          value={stats.total}
          hint={`${stats.active} active in 30 days`}
        />
        <KpiCell
          label="Telegram Linked"
          icon={<TelegramLogo size={16} />}
          iconClass="bg-sky-50 text-sky-600"
          value={stats.linked}
          suffix={`/ ${stats.total}`}
          hint={`${stats.unlinked} not linked yet`}
        />
        <KpiCell
          label="Reports"
          className="pl-0 lg:pl-5"
          icon={<Bug size={16} />}
          iconClass="bg-red-50 text-red-600"
          value={stats.reports}
          hint={`${stats.open} still open`}
        />
      </section>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-[240px] max-w-full">
          <MagnifyingGlass
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email…"
            className="bg-white pl-9"
            data-testid="external-search"
          />
        </div>
        <div className="flex flex-wrap rounded-lg bg-slate-100 p-1">
          {SEGMENTS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSegment(key)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                segment === key
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              {label} ({segmentCount[key]})
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="w-[200px]">
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger className="bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Project: All</SelectItem>
              {activeProjects.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-[190px]">
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Reporter</th>
                <th className="px-4 py-3 font-semibold">Telegram</th>
                <th className="px-4 py-3 font-semibold">Projects</th>
                <th className="px-4 py-3 text-right font-semibold">Reports</th>
                <th className="px-4 py-3 font-semibold">Last report</th>
                <th className="w-10 px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {pager.pageRows.map((u) => (
                <tr
                  key={u.id}
                  onClick={() => openUser(u)}
                  className="group cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50"
                  data-testid={`external-row-${u.id}`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Initials name={u.name} />
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">
                          {u.name}
                        </div>
                        <div className="truncate text-xs text-slate-500">
                          {u.email}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <TelegramBadge linked={u.telegram_linked} />
                  </td>
                  <td className="px-4 py-3">
                    <ProjectChips ids={projectsOf(u)} projectMap={projectMap} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-semibold tabular-nums text-slate-900">
                      {u.report_count || 0}
                    </div>
                    <div
                      className={`text-xs tabular-nums ${
                        u.open_count ? "text-red-600" : "text-slate-400"
                      }`}
                    >
                      {u.open_count || 0} open
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <LastReport iso={u.last_report_at} />
                  </td>
                  <td className="px-4 py-3 text-slate-300 group-hover:text-slate-500">
                    <CaretRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p className="p-6 text-center text-sm text-slate-500">
            {loading
              ? "Loading…"
              : filtered
                ? "No reporters match your filters."
                : "No reporters yet."}
          </p>
        )}
        <TablePager {...pager} />
      </div>

      <AddReporterDialog
        open={adding}
        onOpenChange={setAdding}
        onCreated={async (created, chooseProjects) => {
          await load();
          if (!chooseProjects) return;
          // Akun baru belum punya proyek: buka panel untuk memilih.
          setSelected({ ...created, telegram_linked: false });
          setPicked([]);
          setProjectSearch("");
        }}
      />

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(next) => !next && !busy && setSelected(null)}
      >
        <SheetContent side="right" className="flex flex-col gap-4 sm:max-w-md">
          {selected && (
            <>
              <SheetHeader className="text-left">
                <div className="flex items-center gap-3">
                  <Initials name={selected.name} size="h-11 w-11 text-sm" />
                  <div className="min-w-0 flex-1">
                    <SheetTitle className="truncate">
                      {selected.name}
                    </SheetTitle>
                    <SheetDescription className="truncate">
                      {selected.email}
                    </SheetDescription>
                  </div>
                  {!editingAcct && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mr-6 shrink-0"
                      onClick={() => setEditingAcct(true)}
                      data-testid="external-edit"
                    >
                      <PencilSimple size={14} /> Edit
                    </Button>
                  )}
                </div>
              </SheetHeader>

              {editingAcct && (
                <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase text-slate-500">
                      Edit account
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAcct({
                          name: selected.name,
                          email: selected.email,
                          password: "",
                        });
                        setEditingAcct(false);
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                  <AcctField label="Name">
                    <Input
                      value={acct.name}
                      onChange={(e) =>
                        setAcct((a) => ({ ...a, name: e.target.value }))
                      }
                      className="h-9 text-sm"
                      data-testid="external-edit-name"
                    />
                  </AcctField>
                  <AcctField label="Email">
                    <Input
                      type="email"
                      value={acct.email}
                      onChange={(e) =>
                        setAcct((a) => ({ ...a, email: e.target.value }))
                      }
                      className="h-9 text-sm"
                      data-testid="external-edit-email"
                    />
                  </AcctField>
                  <AcctField label="New password" hint="Leave blank to keep the current password.">
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={acct.password}
                      onChange={(e) =>
                        setAcct((a) => ({ ...a, password: e.target.value }))
                      }
                      className="h-9 text-sm"
                      data-testid="external-edit-password"
                    />
                  </AcctField>
                </div>
              )}

              <div className="flex divide-x divide-slate-200 rounded-lg border border-slate-200">
                <Stat label="Reports">{selected.report_count || 0}</Stat>
                <Stat label="Open">
                  <span
                    className={selected.open_count ? "text-red-600" : undefined}
                  >
                    {selected.open_count || 0}
                  </span>
                </Stat>
                <Stat label="Last report">
                  {asDate(selected.last_report_at)
                    ? relative(asDate(selected.last_report_at))
                    : "Never"}
                </Stat>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm">
                <span className="flex items-center gap-2 text-slate-700">
                  Telegram <TelegramBadge linked={selected.telegram_linked} />
                </span>
                {selected.telegram_linked && (
                  <button
                    type="button"
                    onClick={unlink}
                    disabled={busy}
                    className="text-xs font-semibold text-red-600 hover:text-red-700"
                  >
                    Unlink Telegram
                  </button>
                )}
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    Projects they can report to
                  </span>
                  <span className="text-xs text-slate-400">
                    {picked.length} selected
                  </span>
                </div>
                <div className="relative">
                  <MagnifyingGlass
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <Input
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder="Search projects…"
                    className="h-9 pl-8 text-sm"
                  />
                </div>
                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
                  {sheetProjects.map((p) => (
                    <label
                      key={p.id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                        picked.includes(p.id)
                          ? "border-blue-200 bg-blue-50/60"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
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
                      <span className="min-w-0 flex-1 truncate text-slate-800">
                        {p.name}
                      </span>
                      {p.status === "Archived" ? (
                        <span className="text-[11px] text-slate-400">
                          Archived
                        </span>
                      ) : (
                        p.code && (
                          <span className="text-[11px] font-semibold text-slate-400">
                            {p.code}
                          </span>
                        )
                      )}
                    </label>
                  ))}
                  {!sheetProjects.length && (
                    <p className="py-4 text-center text-sm text-slate-400">
                      No projects match.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 border-t border-slate-200 pt-3">
                <Button
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700 disabled:text-slate-400"
                  onClick={removeAccount}
                  disabled={busy || (selected.report_count || 0) > 0}
                  title={
                    (selected.report_count || 0) > 0
                      ? `Has ${selected.report_count} reports, so it can't be deleted`
                      : "Delete this account"
                  }
                  data-testid="external-delete"
                >
                  <Trash size={16} /> Delete
                </Button>
                <div className="flex-1" />
                <Button
                  variant="outline"
                  onClick={() => setSelected(null)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button onClick={save} disabled={busy}>
                  {busy ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
