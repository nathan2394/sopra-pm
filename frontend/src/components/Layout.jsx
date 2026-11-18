import { NavLink, Outlet, useLocation } from "react-router-dom";
import UserPicker from "@/components/UserPicker";
import {
  ChartLine,
  ClipboardText,
  Rocket,
  Presentation,
  Kanban,
  ListChecks,
  Users,
  Calendar,
  GridFour,
  Lightning,
  FolderOpen,
  VideoCamera,
} from "@phosphor-icons/react";

// The menu is grouped the way the work actually runs: plan it, deliver it,
// report on it. Eleven flat links gave no hint which page answered which
// question — and "Weekly Summary" sitting next to "Sprints" read as if they
// belonged together, which they do not.
//
// `hint` is the tooltip on hover; `section` (derived below) also drives the
// eyebrow above the page title, so the main area says where you are.
const NAV_GROUPS = [
  {
    label: null,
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
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, section: g.label })),
);

// Every route gets a title. Anything missing here used to fall back to
// "SOPRA PM", which told the reader nothing about the page they were on.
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
};

export default function Layout() {
  const location = useLocation();
  const onProjectDetail =
    location.pathname.startsWith("/projects/") && location.pathname !== "/projects";

  const title = onProjectDetail
    ? "Project Detail"
    : TITLES[location.pathname] || "SOPRA PM";

  // A project detail page belongs to Projects, so it keeps that section.
  const section =
    NAV_ITEMS.find((i) => i.to === (onProjectDetail ? "/projects" : location.pathname))
      ?.section || null;

  return (
    <div className="h-screen overflow-hidden flex bg-[#F8F9FA]" data-testid="app-root">
      {/* Sidebar */}
      <aside
        className="w-60 shrink-0 h-screen border-r border-slate-200 bg-white flex flex-col"
        data-testid="sidebar"
      >
        <div className="p-5 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-sm bg-[#0033CC] flex items-center justify-center">
              <Lightning size={18} weight="fill" color="white" />
            </div>
            <div>
              <div className="font-display font-black text-base tracking-tight text-slate-900 leading-none">
                SOPRA PM
              </div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500 mt-0.5">
                IT Control Room
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto p-3 scrollbar-thin">
          {NAV_GROUPS.map((group, gi) => (
            <div key={group.label || "top"} className={gi === 0 ? "" : "mt-4"}>
              {group.label && (
                <div
                  className="px-3 pb-1.5 text-[10px] font-mono uppercase tracking-widest text-slate-400"
                  data-testid={`nav-group-${group.label.toLowerCase()}`}
                >
                  {group.label}
                </div>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === "/"}
                      title={item.hint}
                      data-testid={item.testId}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-sm text-sm transition-colors ${
                          isActive
                            ? "bg-[#0033CC] text-white font-semibold"
                            : "text-slate-700 hover:bg-slate-100"
                        }`
                      }
                    >
                      <Icon size={18} weight="duotone" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div
          className="p-4 border-t border-slate-200 shrink-0"
          data-testid="active-cycle"
        >
          <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
            Active Cycle
          </div>
          <div className="font-display font-bold text-slate-900 mt-1">
            Q3 2026
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Jul – Sep · 6 sprints
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        <header
          className="border-b border-slate-200 bg-white px-8 py-4 flex items-center justify-between shrink-0"
          data-testid="page-header"
        >
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
              IT Department{section ? ` · ${section}` : " · Project Manager Console"}
            </div>
            <h1
              className="font-display font-black text-2xl tracking-tighter text-slate-900 mt-0.5"
              data-testid="page-title"
            >
              {title}
            </h1>
          </div>
          <div className="flex items-center gap-4">
            <UserPicker />
            <div className="text-right">
              <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
                Today
              </div>
              <div className="text-sm font-semibold text-slate-900 font-mono">
                {new Date().toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </div>
            </div>
          </div>
        </header>
        <div className="flex-1 min-h-0 overflow-auto p-8 scrollbar-thin">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
