import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { fetchQaFindings } from "@/lib/api";
import { unreadCount } from "@/components/mobile/ticketSeen";
import { ChatCircle, House, Plus, Ticket, User } from "@phosphor-icons/react";
import { useAuth } from "@/lib/AuthContext";
import { qaCanDev, qaCanTest } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import TeamChat from "@/components/chat/TeamChat";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const tab =
  "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium";

export default function MobileShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [accountOpen, setAccountOpen] = useState(false);
  const canReport = qaCanTest(user?.role);
  const isDev = qaCanDev(user?.role);
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const canChat = isDev || canReport;
  // Dibaca NotificationButton di header halaman lewat useOutletContext.
  const outletContext = useMemo(() => ({ unread }), [unread]);

  // Count tickets with something new for this person. Re-checked on every page
  // change and when the app comes back to the foreground; a failed fetch just
  // leaves the badge as it was.
  useEffect(() => {
    if (!user?.id) return undefined;
    let live = true;
    const check = () =>
      fetchQaFindings()
        .then((rows) => {
          // Lonceng hanya progres; balasan pelapor dihitung di Messages.
          if (live) setUnread(unreadCount(rows, isDev, user.id, false));
        })
        .catch(() => {});
    check();
    window.addEventListener("focus", check);
    return () => {
      live = false;
      window.removeEventListener("focus", check);
    };
  }, [location.pathname, user?.id, isDev]);

  return (
    <div
      className="mx-auto flex h-[100dvh] max-w-[480px] flex-col bg-slate-50"
      data-testid="mobile-shell"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Outlet context={outletContext} />
      </div>

      <nav className="flex items-end border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
        <NavLink
          to="/m"
          end
          className={({ isActive }) =>
            `${tab} ${isActive ? "text-blue-600" : "text-slate-400"}`
          }
        >
          <House size={22} weight="bold" />
          Home
        </NavLink>

        <NavLink
          to="/m/tiket"
          className={({ isActive }) =>
            `${tab} ${isActive ? "text-blue-600" : "text-slate-400"}`
          }
        >
          <Ticket size={22} weight="bold" />
          Findings
        </NavLink>

        {canReport ? (
          <div className="flex flex-1 flex-col items-center">
            <button
              type="button"
              onClick={() => navigate("/m/lapor")}
              aria-label="Report finding"
              className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg"
            >
              <Plus size={24} weight="bold" />
            </button>
            <span className="py-1 text-[11px] font-medium text-blue-600">
              Report
            </span>
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {canChat ? (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            aria-label={
              chatUnread ? `Messages, ${chatUnread} unread` : "Messages"
            }
            className={`${tab} text-slate-400`}
            data-testid="mobile-chat"
          >
            <span className="relative">
              <ChatCircle size={22} weight="bold" />
              {chatUnread > 0 && (
                <span
                  data-testid="mobile-chat-unread"
                  className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white"
                >
                  {chatUnread > 9 ? "9+" : chatUnread}
                </span>
              )}
            </span>
            Messages
          </button>
        ) : (
          <div className="flex-1" />
        )}

        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          className={`${tab} text-slate-400`}
        >
          <User size={22} />
          Account
        </button>
      </nav>

      <TeamChat
        mobile
        open={chatOpen}
        onOpenChange={setChatOpen}
        onUnreadChange={setChatUnread}
      />

      <Sheet open={accountOpen} onOpenChange={setAccountOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader className="text-left">
            <SheetTitle>{user?.name || "Account"}</SheetTitle>
            <SheetDescription>{user?.role || "—"}</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => navigate("/projects")}
            >
              Open desktop version
            </Button>
            <Button
              className="w-full"
              onClick={() => {
                logout();
                navigate("/login");
              }}
            >
              Log out
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
