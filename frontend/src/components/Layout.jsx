import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import UserPicker from "@/components/UserPicker";
import TeamNotificationBell from "@/components/TeamNotificationBell";
import TeamChat from "@/components/chat/TeamChat";
import NexoraLogo, { APP_VERSION } from "@/components/NexoraLogo";
import { useAuth } from "@/lib/AuthContext";
import { isAdminRole } from "@/lib/constants";
import {
  CaretDown,
  ChartLine,
  ClipboardText,
  Rocket,
  Presentation,
  Kanban,
  List,
  ListChecks,
  Users,
  Calendar,
  GridFour,
  FolderOpen,
  VideoCamera,
  X,
  Bug,
  UserCircle,
  Lightbulb,
} from "@phosphor-icons/react";

const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      {
        to: "/",
        label: "Dashboard",
        icon: ChartLine,
        testId: "nav-dashboard",
        hint: "Delivery health across every project",
      },
    ],
  },
  {
    label: "Plan",
    items: [
      {
        to: "/projects",
        label: "Projects",
        icon: FolderOpen,
        testId: "nav-projects",
        hint: "Every project, its owner and its status",
      },
      {
        to: "/roadmap",
        label: "Roadmap",
        icon: GridFour,
        testId: "nav-roadmap",
        hint: "The quarter, laid out sprint by sprint",
      },
      {
        to: "/sprints",
        label: "Sprints",
        icon: Calendar,
        testId: "nav-sprints",
        hint: "Sprint dates, scope and capacity",
      },
      {
        to: "/backlog",
        label: "Backlog",
        icon: ListChecks,
        testId: "nav-backlog",
        hint: "Work waiting to be pulled into a sprint",
      },
    ],
  },
  {
    label: "Deliver",
    items: [
      {
        to: "/board",
        label: "Sprint Board",
        icon: Kanban,
        testId: "nav-board",
        hint: "The current sprint, column by column",
      },
      {
        to: "/daily",
        label: "Daily Tasks",
        icon: ClipboardText,
        testId: "nav-daily",
        hint: "What each person logged, day by day",
      },
      {
        to: "/deployments",
        label: "Deployments",
        icon: Rocket,
        testId: "nav-deployments",
        hint: "Releases and what shipped in them",
      },
    ],
  },
  {
    label: "Quality",
    items: [
      {
        to: "/quality",
        label: "QA & Bugs",
        icon: Bug,
        testId: "nav-quality",
        hint: "Testing and production findings with QA ownership",
      },
      {
        to: "/ideas",
        label: "Ideas",
        icon: Lightbulb,
        testId: "nav-ideas",
        hint: "Monthly ideas from external reporters",
        adminOnly: true,
      },
    ],
  },
  {
    label: "Report",
    items: [
      {
        to: "/weekly",
        label: "Weekly Summary",
        icon: Presentation,
        testId: "nav-weekly",
        hint: "The weekly report for management",
      },
      {
        to: "/presenters",
        label: "Weekly Presenter",
        icon: VideoCamera,
        testId: "nav-presenters",
        hint: "Who presents which project, and the recording",
      },
    ],
  },
  {
    label: "Organisation",
    items: [
      {
        to: "/team",
        label: "Team",
        icon: Users,
        testId: "nav-team",
        hint: "People, roles and ownership",
      },
      {
        to: "/external",
        label: "Users",
        icon: UserCircle,
        testId: "nav-external",
        hint: "External reporters and their projects",
        adminOnly: true,
      },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, section: group.label })),
);

const TITLES = {
  "/": "Delivery Dashboard",
  "/projects": "Projects",
  "/backlog": "Product Backlog",
  "/board": "Sprint Board",
  "/daily": "Daily Tasks",
  "/weekly": "Weekly Summary",
  "/presenters": "Weekly Presenter",
  "/sprints": "Sprint Management",
  "/roadmap": "Quarterly Roadmap",
  "/deployments": "Deployments",
  "/team": "Team & Ownership",
  "/external": "External Reporters",
  "/quality": "QA & Bug Control",
  "/ideas": "Ideas",
};

const SIDEBAR_COLLAPSED_KEY = "sopra_pm_sidebar_collapsed";

export default function Layout() {
  const location = useLocation();
  const { user } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(() =>
    Object.fromEntries(NAV_GROUPS.map((group) => [group.label, true])),
  );

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    } catch {
      // Storage can be unavailable in restricted browser contexts.
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // The layout still works when storage is unavailable.
      }
      return next;
    });
  };

  const onProjectDetail =
    location.pathname.startsWith("/projects/") &&
    location.pathname !== "/projects";
  const onQualityProject =
    location.pathname.startsWith("/quality/") &&
    location.pathname !== "/quality";
  const activePath = onProjectDetail ? "/projects" : location.pathname;
  const title = onProjectDetail
    ? "Project Detail"
    : onQualityProject
      ? "Project QA Workspace"
      : TITLES[location.pathname] || "Nexora Devops";
  const section =
    NAV_ITEMS.find(
      (item) => item.to === (onQualityProject ? "/quality" : activePath),
    )?.section || "Project Manager";

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900"
      data-testid="app-root"
    >
      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-slate-950/40 md:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-white px-3 py-5 transition-[width,transform] duration-200 select-none ${
          collapsed ? "md:w-[72px]" : "md:w-[280px]"
        } w-[280px] ${mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}
        data-testid="sidebar"
      >
        <div className={`shrink-0 ${collapsed ? "md:px-0" : "md:px-2"} px-2`}>
          <NexoraLogo
            compact={collapsed}
            className={collapsed ? "justify-center" : ""}
          />
          <div className="mt-5 h-px bg-slate-200/80" />
        </div>

        <nav className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden pr-1 scrollbar-thin">
          {NAV_GROUPS.map((group) => {
            const expanded = collapsed || expandedGroups[group.label];
            return (
              <div key={group.label} className="space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedGroups((current) => ({
                      ...current,
                      [group.label]: !current[group.label],
                    }))
                  }
                  aria-expanded={expanded}
                  className={`w-full items-center px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 transition-colors hover:text-slate-600 ${
                    collapsed ? "md:hidden" : "flex"
                  }`}
                >
                  {group.label}
                  <CaretDown
                    size={12}
                    weight="bold"
                    className={`ml-auto transition-transform duration-200 ${
                      expanded ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {expanded && (
                  <div className="space-y-1">
                    {group.items
                      .filter(
                        (item) => !item.adminOnly || isAdminRole(user?.role),
                      )
                      .map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.to === "/"}
                            title={collapsed ? item.hint : undefined}
                            aria-label={collapsed ? item.label : undefined}
                            data-testid={item.testId}
                            className={({ isActive }) =>
                              `flex min-h-10 w-full items-center rounded-xl text-[13px] transition-all duration-150 ${
                                collapsed
                                  ? "md:justify-center md:px-0"
                                  : "gap-3 px-3"
                              } gap-3 px-3 ${
                                isActive
                                  ? "bg-blue-600 font-medium text-white shadow-sm shadow-blue-500/20"
                                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              }`
                            }
                          >
                            <Icon
                              size={18}
                              weight="duotone"
                              className="shrink-0"
                            />
                            <span className={collapsed ? "md:hidden" : ""}>
                              {item.label}
                            </span>
                          </NavLink>
                        );
                      })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div
          className="mt-3 shrink-0 border-t border-slate-100 pt-3"
          data-testid="active-cycle"
        >
          <div
            className={`rounded-xl border border-slate-200/80 bg-slate-50/70 ${
              collapsed ? "md:p-2 md:text-center" : "p-2.5"
            }`}
          >
            <div
              className={`text-[10px] font-mono uppercase tracking-[0.14em] text-slate-500 ${
                collapsed ? "md:hidden" : ""
              }`}
            >
              Active Cycle
            </div>
            <div
              className={`font-display font-bold text-slate-800 ${collapsed ? "md:text-[10px]" : "mt-1 text-sm"}`}
            >
              Q3 2026
            </div>
            <div
              className={`text-[11px] text-slate-500 ${collapsed ? "md:hidden" : "mt-0.5"}`}
            >
              Jul – Sep · 6 sprints
            </div>
            <div
              className={`mt-1 text-[10px] text-slate-400 ${collapsed ? "md:hidden" : ""}`}
            >
              Nexora Devops {APP_VERSION}
            </div>
          </div>
        </div>
      </aside>

      <main
        className={`min-w-0 transition-[margin] duration-200 ${
          collapsed ? "md:ml-[72px]" : "md:ml-[280px]"
        }`}
      >
        <header
          className="sticky top-0 z-20 flex h-12 items-center border-b border-slate-200 bg-white px-3"
          data-testid="page-header"
        >
          <button
            type="button"
            onClick={() => {
              if (window.matchMedia("(min-width: 768px)").matches) {
                toggleCollapsed();
              } else {
                setMobileOpen((current) => !current);
              }
            }}
            title={collapsed ? "Expand sidebar" : "Minimize sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Minimize sidebar"}
            aria-expanded={!collapsed}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
          >
            {mobileOpen ? <X size={20} /> : <List size={21} />}
          </button>
          <div className="ml-3 min-w-0">
            <div className="truncate text-[10px] font-mono uppercase tracking-[0.14em] text-slate-500">
              IT Department · {section}
            </div>
            <h1
              className="truncate font-display text-base font-bold tracking-tight"
              data-testid="page-title"
            >
              {title}
            </h1>
          </div>
          <div className="ml-auto flex items-center gap-3 pl-3">
            <TeamNotificationBell />
            <UserPicker compact />
            <div className="hidden text-right lg:block">
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-500">
                Today
              </div>
              <div className="font-mono text-xs font-semibold text-slate-800">
                {new Date().toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </div>
            </div>
          </div>
        </header>

        {/* pb-16: ruang untuk tab Messages di tepi bawah kanan. */}
        <div className="min-h-[calc(100vh-3rem)] p-4 pb-16 sm:p-6 sm:pb-16 scrollbar-thin">
          <Outlet />
        </div>
      </main>
      <TeamChat />
    </div>
  );
}
