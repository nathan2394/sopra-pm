import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  askReporter,
  fetchQaAttachmentObjectUrl,
  fetchQaFindings,
} from "@/lib/api";
import { qaCanDev, qaCanTest } from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { watches } from "@/components/mobile/ticketSeen";
import ChatWidget from "@/components/chat/ChatWidget";

const REFRESH_MS = 20000;

/**
 * Chat tim dengan pelapor eksternal. Desktop: tab di kanan bawah semua halaman.
 * HP (mobile): layar penuh, dibuka lewat open/onOpenChange dari MobileShell.
 */
export default function TeamChat({
  mobile = false,
  open,
  onOpenChange,
  onUnreadChange,
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isDev = qaCanDev(user?.role);
  const allowed = isDev || qaCanTest(user?.role);
  const [findings, setFindings] = useState([]);

  const load = useCallback(
    () =>
      fetchQaFindings()
        .then(setFindings)
        .catch(() => {}),
    [],
  );

  // Diambil ulang saat pindah halaman, saat tab terlihat lagi, dan tiap 20 detik
  // selama tab terlihat (tab di belakang tidak membebani server).
  useEffect(() => {
    if (!allowed || !user?.id) return undefined;
    load();
    const tick = () => document.visibilityState === "visible" && load();
    const timer = setInterval(tick, REFRESH_MS);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [allowed, user?.id, location.pathname, load]);

  const external = useMemo(
    () =>
      findings.filter(
        (f) =>
          f.reported_by_role === "Eksternal" && watches(f, isDev, user?.id),
      ),
    [findings, isDev, user?.id],
  );

  if (!allowed || !user?.id) return null;

  const send = async (finding, text) => {
    try {
      const result = await askReporter(finding.id, text);
      if (result?.finding)
        setFindings((rows) =>
          rows.map((f) => (f.id === finding.id ? result.finding : f)),
        );
      else load();
      return true;
    } catch (error) {
      toast.error(
        error?.response?.data?.detail || "Could not send the message.",
      );
      return false;
    }
  };

  return (
    <ChatWidget
      findings={external}
      side="team"
      includeEmpty
      reporterName={(f) => f.reported_by_name}
      metaOf={(f) => [f.bug_ref, f.project_name, f.reported_by_name]}
      onSend={send}
      loadFile={fetchQaAttachmentObjectUrl}
      onOpenTicket={(f) =>
        navigate(
          mobile
            ? `/m/tiket/${f.id}`
            : `/quality/${f.project_id}?finding=${f.id}`,
        )
      }
      mobile={mobile}
      open={open}
      onOpenChange={onOpenChange}
      onUnreadChange={onUnreadChange}
      storageKey={`qa-chat-seen:${user.id}`}
    />
  );
}
