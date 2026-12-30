import { useEffect, useState } from "react";
import {
  Bell,
  CaretLeft,
  CaretRight,
  ChatCircle,
  House,
  MagnifyingGlass,
  Plus,
  SignOut,
  TelegramLogo,
  Ticket,
  User,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import NexoraLogo from "@/components/NexoraLogo";
import StatusBadge, {
  formatDate,
  KategoriText,
} from "@/components/external/StatusBadge";
import { envLabel, TELEGRAM_BOT_URL } from "@/lib/constants";

const PAGE = 20;
const tabCls =
  "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium";
const timeOf = (value) =>
  new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

function Note({ title, children, action }) {
  return (
    <div className="m-4 rounded-md border border-slate-200 bg-white px-4 py-10 text-center">
      {title && <div className="font-semibold text-slate-900">{title}</div>}
      <div className="mt-1 text-sm text-slate-500">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function HomeTab({
  me,
  projects,
  findings,
  project,
  allValue,
  environments,
  environment,
  onEnvironment,
  projectFindings,
  kpis,
  onKpi,
  onPickProject,
}) {
  if (!project) {
    return (
      <div className="space-y-3 p-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Hi, {me?.name || "there"}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Choose a project to see its findings and report a problem.
          </p>
        </div>
        <ul className="space-y-2">
          {projects.map((p) => {
            const open = findings.filter(
              (f) =>
                f.project_id === p.id && f.is_mine && f.status !== "Closed",
            ).length;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onPickProject(p.id)}
                  className="flex w-full items-center gap-3 rounded-md border border-slate-200 bg-white p-3 text-left active:bg-slate-50"
                  data-testid={`portal-project-${p.id}`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: p.color || "#94a3b8" }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">
                      {p.name}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {open} not closed
                    </span>
                  </span>
                  {p.uat_active && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                      UAT
                    </span>
                  )}
                  <CaretRight size={16} className="shrink-0 text-slate-400" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <div>
        {projects.length > 1 && (
          <button
            type="button"
            onClick={() => onPickProject(null)}
            className="mb-1 flex items-center gap-1 text-sm text-blue-700"
            data-testid="portal-all-projects"
          >
            <CaretLeft size={14} /> All projects
          </button>
        )}
        <h1 className="break-words text-xl font-semibold text-slate-900">
          {project.name}
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Track the issues you reported and their progress.
        </p>
      </div>

      <div
        className="flex w-full rounded-lg bg-slate-100 p-1"
        data-testid="portal-env-tabs"
      >
        {environments.map((env) => (
          <button
            key={env}
            type="button"
            aria-pressed={environment === env}
            onClick={() => onEnvironment(env)}
            className={`flex-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold ${
              environment === env
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-500"
            }`}
          >
            {env === allValue ? "All" : envLabel(env)} (
            {
              projectFindings.filter(
                (f) => env === allValue || f.environment === env,
              ).length
            }
            )
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3" data-testid="portal-kpi-strip">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onKpi(k.value)}
            className="rounded-md border border-slate-200 bg-white p-3 text-left active:bg-slate-50"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-medium text-slate-600">
                {k.label}
              </span>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${k.iconClass}`}
              >
                {k.icon}
              </span>
            </div>
            <div className="mt-1 text-[28px] font-semibold leading-9 tabular-nums text-slate-900">
              {k.count}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function FindingCard({ f, showMine, onOpen }) {
  const Tag = f.is_mine ? "button" : "div";
  return (
    <Tag
      {...(f.is_mine && { type: "button", onClick: () => onOpen(f.id) })}
      className={`flex w-full items-center gap-3 rounded-md border border-slate-200 bg-white p-3 text-left ${
        f.is_mine ? "active:bg-slate-50" : ""
      }`}
      data-testid={`portal-row-${f.id}`}
    >
      <div className="min-w-0 flex-1">
        <div className="break-words text-sm font-medium text-slate-900">
          {f.title}
        </div>
        <div className="mt-0.5 break-words text-xs text-slate-500">
          {f.bug_ref} · {envLabel(f.environment)}
          {showMine && f.is_mine && (
            <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
              Mine
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <StatusBadge status={f.status} />
          <KategoriText kategori={f.kategori} />
          <span className="tabular-nums">{formatDate(f.found_at)}</span>
        </div>
      </div>
      {f.is_mine && (
        <CaretRight size={16} className="shrink-0 text-slate-400" />
      )}
    </Tag>
  );
}

function ReportsTab({
  project,
  mineCount,
  scopedCount,
  segment,
  onSegment,
  search,
  onSearch,
  status,
  onStatus,
  statusOptions,
  rows,
  limit,
  onMore,
  onClear,
  onOpen,
  onReport,
  canReport,
}) {
  if (!project)
    return <Note title="No project selected">Choose a project on Home.</Note>;
  const sourceCount = segment === "mine" ? mineCount : scopedCount;
  return (
    <div className="space-y-3 p-4">
      <h1 className="break-words text-xl font-semibold text-slate-900">
        {project.name}
      </h1>
      {/* <div className="flex w-full rounded-lg bg-slate-100 p-1">
        {[
          ["mine", "My reports", mineCount],
          ["all", "All findings", scopedCount],
        ].map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            aria-pressed={segment === key}
            onClick={() => onSegment(key)}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${
              segment === key
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-500"
            }`}
          >
            {label} ({count})
          </button>
        ))}
      </div> */}
      <div className="relative">
        <MagnifyingGlass
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <Input
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search title or bug number"
          aria-label="Search findings"
          className="bg-white pl-9"
        />
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {statusOptions.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={status === key}
            onClick={() => onStatus(key)}
            className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${
              status === key
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length > 0 ? (
        <>
          <ul className="space-y-2">
            {rows.slice(0, limit).map((f) => (
              <li key={f.id}>
                <FindingCard
                  f={f}
                  showMine={segment === "all"}
                  onOpen={onOpen}
                />
              </li>
            ))}
          </ul>
          {rows.length > limit && (
            <Button variant="outline" className="w-full" onClick={onMore}>
              Show more ({rows.length - limit})
            </Button>
          )}
        </>
      ) : sourceCount > 0 ? (
        <Note
          title="No matching findings"
          action={
            <Button variant="outline" onClick={onClear}>
              Clear filters
            </Button>
          }
        >
          Try another keyword or filter.
        </Note>
      ) : segment === "mine" ? (
        <Note
          title="You have not reported anything yet"
          action={
            canReport && (
              <Button
                className="bg-blue-600 hover:bg-blue-700"
                onClick={onReport}
              >
                <Plus size={16} className="mr-1.5" /> Add finding
              </Button>
            )
          }
        >
          Found a problem? Send it here and follow its progress.
        </Note>
      ) : (
        <Note title="No findings yet">
          Findings from your projects will appear here.
        </Note>
      )}
    </div>
  );
}

function NotificationsTab({ notifications, onOpen }) {
  const { items, markAllRead } = notifications;
  const unread = items.filter((n) => !n.read).length;
  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Notifications</h1>
        {unread > 0 && (
          <button
            type="button"
            className="text-xs font-semibold text-blue-600"
            onClick={markAllRead}
          >
            Mark all as read
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <Note>No notifications yet.</Note>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.key}>
              <button
                type="button"
                onClick={() => onOpen(n.findingId)}
                className="flex w-full gap-2 rounded-md border border-slate-200 bg-white p-3 text-left active:bg-slate-50"
              >
                <span
                  aria-hidden="true"
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    n.read ? "bg-transparent" : "bg-blue-600"
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-sm ${
                      n.read ? "text-slate-500" : "font-semibold text-slate-900"
                    }`}
                  >
                    {n.text}
                    {!n.read && <span className="sr-only"> (unread)</span>}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {n.bugRef} · {n.title}
                  </span>
                  <span className="block text-xs text-slate-400">
                    {timeOf(n.at)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Portal pelapor di HP: kerangka bergaya /m (bar bawah). Semua data dan aksi
 * datang dari ExternalPortal lewat props; di sini hanya tampilan.
 */
export default function PortalMobile(props) {
  const {
    me,
    projects,
    project,
    loading,
    error,
    onRetry,
    notifications,
    chatUnread = 0,
    onChat,
    onOpen,
    onReport,
    canReport,
    onSignOut,
    resetKey,
  } = props;
  const [tab, setTab] = useState("home");
  const [accountOpen, setAccountOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const unread = notifications.items.filter((n) => !n.read).length;

  // Daftar kembali ke 20 baris pertama setiap filter berubah.
  useEffect(() => {
    setLimit(PAGE);
  }, [resetKey]);

  let body;
  if (loading) body = <Note>Loading…</Note>;
  else if (error)
    body = (
      <Note
        title={error}
        action={
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        }
      >
        Check your connection, then try again.
      </Note>
    );
  else if (projects.length === 0)
    body = (
      <Note title="No project yet">
        An admin will assign you to a project. You can report findings after
        that.
      </Note>
    );
  else if (tab === "home")
    body = (
      <HomeTab
        {...props}
        onKpi={(value) => {
          props.onKpi(value);
          setTab("reports");
        }}
      />
    );
  else if (tab === "reports")
    body = (
      <ReportsTab
        {...props}
        limit={limit}
        onMore={() => setLimit((n) => n + PAGE)}
      />
    );
  else
    body = <NotificationsTab notifications={notifications} onOpen={onOpen} />;

  const nav = (to, label, Icon) => (
    <button
      type="button"
      onClick={() => setTab(to)}
      className={`${tabCls} ${tab === to ? "text-blue-600" : "text-slate-400"}`}
    >
      <Icon size={22} weight="bold" />
      {label}
    </button>
  );

  return (
    <div
      className="mx-auto flex h-[100dvh] max-w-[480px] flex-col bg-slate-50"
      data-testid="portal-mobile"
    >
      <header className="flex items-center gap-2.5 border-b border-slate-200 bg-white px-4 py-2.5">
        <NexoraLogo compact />
        <span className="font-semibold text-slate-900">Report Portal</span>
        <button
          type="button"
          onClick={() => setTab("notifications")}
          aria-label={
            unread ? `Notifications, ${unread} unread` : "Notifications"
          }
          className={`relative -mr-1.5 ml-auto rounded-md p-1.5 active:bg-slate-100 ${
            tab === "notifications" ? "text-blue-600" : "text-slate-600"
          }`}
          data-testid="portal-notifications"
        >
          <Bell size={22} />
          {unread > 0 && (
            <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>

      <nav className="flex items-end border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
        {nav("home", "Home", House)}
        {nav("reports", "Reports", Ticket)}

        <div className="flex flex-1 flex-col items-center">
          <button
            type="button"
            onClick={() => (project ? onReport() : setTab("home"))}
            disabled={!!project && !canReport}
            aria-label="Add finding"
            data-testid="portal-report"
            className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg disabled:bg-slate-300"
          >
            <Plus size={24} weight="bold" />
          </button>
          <span className="py-1 text-[11px] font-medium text-blue-600">
            Report
          </span>
        </div>

        <button
          type="button"
          onClick={onChat}
          disabled={!onChat}
          aria-label={
            chatUnread ? `Messages, ${chatUnread} unread` : "Messages"
          }
          className={`${tabCls} text-slate-400`}
          data-testid="portal-chat"
        >
          <span className="relative">
            <ChatCircle size={22} weight="bold" />
            {chatUnread > 0 && (
              <span
                className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white"
                data-testid="chat-unread"
              >
                {chatUnread > 9 ? "9+" : chatUnread}
              </span>
            )}
          </span>
          Messages
        </button>

        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          className={`${tabCls} text-slate-400`}
        >
          <User size={22} />
          Account
        </button>
      </nav>

      <Sheet open={accountOpen} onOpenChange={setAccountOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader className="text-left">
            <SheetTitle>{me?.name || "Account"}</SheetTitle>
            <SheetDescription>{me?.email || "Reporter"}</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-2">
            <Button variant="outline" className="w-full" asChild>
              <a href={TELEGRAM_BOT_URL} target="_blank" rel="noreferrer">
                <TelegramLogo size={18} className="mr-2 text-sky-600" />
                Telegram bot
              </a>
            </Button>
            <Button className="w-full" onClick={onSignOut}>
              <SignOut size={18} className="mr-2" />
              Sign out
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
