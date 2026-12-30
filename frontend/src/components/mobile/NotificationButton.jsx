import { useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { Bell } from "@phosphor-icons/react";

/** Tombol Notifications di header HP; angka diambil dari MobileShell. */
export default function NotificationButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const unread = useOutletContext()?.unread || 0;
  const active = pathname === "/m/notifikasi";
  return (
    <button
      type="button"
      onClick={() => navigate("/m/notifikasi")}
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className={`relative flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100 ${
        active ? "text-blue-600" : "text-slate-600"
      }`}
      data-testid="mobile-notif-button"
    >
      <Bell size={22} />
      {unread > 0 && (
        <span
          className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white"
          data-testid="mobile-unread-badge"
        >
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </button>
  );
}
