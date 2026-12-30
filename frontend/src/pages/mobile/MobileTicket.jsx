import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CaretLeft, Check } from "@phosphor-icons/react";
import {
  askReporter,
  fetchQaAttachmentObjectUrl,
  fetchQaFindings,
  updateQaFinding,
} from "@/lib/api";
import {
  envLabel,
  qaCanDev,
  qaCanRetest,
  qaCanTest,
  QA_KATEGORI_LABEL,
  QA_KATEGORI_TONE,
  QA_TONE,
} from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { dateOf } from "@/lib/qaScore";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ticketStatus, timeAgo } from "@/components/mobile/ticketUi";
import { markSeen } from "@/components/mobile/ticketSeen";
import RetestActions from "@/components/mobile/RetestActions";
import AttachmentPanel from "@/components/AttachmentPanel";
import { canAskReporter } from "@/components/AskReporter";
import { splitLog } from "@/components/LogMessages";
import ChatPanelThread from "@/components/chat/ChatPanelThread";
import DrawerTabs from "@/components/DrawerTabs";
import { fromReporter, markChatRead } from "@/components/chat/ChatWidget";

const STEPS = ["Reported", "In fix", "Ready to retest", "Closed"];
const STEP_INDEX = { open: 0, reopened: 0, infix: 1, ready: 2, closed: 4 };

const fmt = (iso) =>
  dateOf(iso)?.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }) || "—";

export default function MobileTicket() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [findings, setFindings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const canRetest = qaCanRetest(user?.role);
  const isDev = qaCanDev(user?.role);
  const canTest = qaCanTest(user?.role);
  const [closing, setClosing] = useState(false);
  const [closeAs, setCloseAs] = useState("OK");
  const [closeReason, setCloseReason] = useState("");
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState("detail");

  const load = async () => {
    try {
      setFindings(await fetchQaFindings());
    } catch {
      toast.error("Couldn't load the finding.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const f = findings.find((item) => String(item.id) === id);
  const external = f?.reported_by_role === "Eksternal";
  const messagesTab = external && tab === "messages";

  // Tiket lain dibuka: mulai lagi dari tab Detail.
  useEffect(() => {
    setTab("detail");
    setDraft("");
  }, [id]);

  // Opening a ticket is what clears its "New" marker.
  useEffect(() => {
    if (f && user?.id) markSeen(user.id, f, isDev);
  }, [f?.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Membuka tab Messages juga menghapus angka merah di inbox Messages.
  const reporterCount = f
    ? splitLog(f.description).messages.filter(fromReporter).length
    : 0;
  useEffect(() => {
    if (messagesTab && user?.id)
      markChatRead(`qa-chat-seen:${user.id}`, f.id, reporterCount);
  }, [messagesTab, f?.id, user?.id, reporterCount]);

  const retest = async (value, note) => {
    setBusy(true);
    try {
      await updateQaFinding(f.id, {
        retest_status: value,
        ...(note?.trim() ? { retest_note: note.trim() } : {}),
      });
      toast.success(
        value === "OK" || value === "Diluar Lingkup"
          ? "Finding closed"
          : value === "NOK"
            ? "Finding reopened"
            : "Retest status saved",
      );
      await load();
    } catch (requestError) {
      toast.error(requestError?.response?.data?.detail || "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  const ask = async (finding, text) => {
    try {
      const result = await askReporter(finding.id, text);
      if (result.telegram_notified)
        toast.success("Message sent. Reporter notified on Telegram.");
      else
        toast.warning("Message saved. Please contact the reporter directly.");
      await load();
      return true;
    } catch (requestError) {
      toast.error(
        requestError?.response?.data?.detail || "Could not send the question.",
      );
      return false;
    }
  };

  if (loading)
    return <p className="py-10 text-center text-sm text-slate-400">Loading…</p>;

  if (!f)
    return (
      <div className="p-6 text-center text-sm text-slate-500">
        Finding not found.
        <Button className="mt-4 w-full" onClick={() => navigate("/m/tiket")}>
          Back
        </Button>
      </div>
    );

  const status = ticketStatus(f);
  const log = splitLog(f.description);
  const current = STEP_INDEX[status.key];
  const devInitials = (f.check_by_name || "?")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div
      className={`flex flex-col ${messagesTab ? "h-full" : "min-h-full"}`}
      data-testid="mobile-ticket"
    >
      <header className="flex items-center gap-2 bg-white px-4 py-4">
        <button
          type="button"
          onClick={() => navigate("/m/tiket")}
          aria-label="Back"
        >
          <CaretLeft size={22} />
        </button>
        <h1 className="text-base font-bold text-slate-900">
          Finding {f.bug_ref}
        </h1>
      </header>

      {external && (
        <DrawerTabs
          inline
          tab={tab}
          onChange={setTab}
          count={log.messages.length}
        />
      )}

      {messagesTab ? (
        <div
          className="flex min-h-0 flex-1 flex-col bg-white"
          data-testid="mobile-ticket-messages"
        >
          <ChatPanelThread
            key={f.id}
            messages={log.messages}
            isMine={(m) => !fromReporter(m)}
            senderOf={(m) =>
              fromReporter(m)
                ? f.reported_by_name || "Reporter"
                : m.sender || "Team"
            }
            closed={status.key === "closed"}
            onSend={
              canAskReporter(f, user?.role) ? (text) => ask(f, text) : undefined
            }
            placeholder={`Reply to ${f.reported_by_name || "the reporter"}…`}
            draft={draft}
            onDraftChange={setDraft}
            autoFocus={false}
            loadFile={fetchQaAttachmentObjectUrl}
          />
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-4 px-4 py-4">
            <div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.pill}`}
              >
                ● {status.label}
              </span>
              <h2 className="mt-2 text-xl font-bold text-slate-900">
                {f.title}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    QA_TONE[QA_KATEGORI_TONE[f.kategori]] || QA_TONE.gray
                  }`}
                >
                  {QA_KATEGORI_LABEL[f.kategori] || f.kategori}
                </span>
                <span>
                  {f.project_code || f.project_name} · {envLabel(f.environment)}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                <span>
                  Reporter:{" "}
                  <span className="font-semibold text-slate-900">
                    {f.reported_by_name || "—"}
                  </span>
                </span>
                {f.reported_by_role === "Eksternal" && (
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                    External
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-start rounded-xl border border-slate-200 bg-white px-3 py-4">
              {STEPS.map((step, index) => {
                const done = index < current;
                const active = index === current;
                return (
                  <div key={step} className="flex flex-1 flex-col items-center">
                    <div className="flex w-full items-center">
                      <div
                        className={`h-0.5 flex-1 ${
                          index === 0
                            ? "bg-transparent"
                            : done || active
                              ? "bg-blue-600"
                              : "bg-slate-200"
                        }`}
                      />
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          done
                            ? "bg-blue-600 text-white"
                            : active
                              ? "border-2 border-orange-500 bg-white"
                              : "border-2 border-slate-200 bg-white"
                        }`}
                      >
                        {done ? (
                          <Check size={14} weight="bold" />
                        ) : active ? (
                          <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
                        ) : null}
                      </span>
                      <div
                        className={`h-0.5 flex-1 ${
                          index === STEPS.length - 1
                            ? "bg-transparent"
                            : done
                              ? "bg-blue-600"
                              : "bg-slate-200"
                        }`}
                      />
                    </div>
                    <span
                      className={`mt-1.5 text-center text-[11px] ${
                        active ? "font-bold text-slate-900" : "text-slate-500"
                      }`}
                    >
                      {step}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Finding log
              </div>
              <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-800">
                {log.original}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {fmt(f.created_at || f.found_at)}
                {f.attachment_count > 0
                  ? ` · ${f.attachment_count} attachment${f.attachment_count > 1 ? "s" : ""}`
                  : ""}
              </p>
              {f.attachment_count > 0 && (
                <div className="mt-3">
                  {/* View only: tap a thumbnail to see it full size. */}
                  <AttachmentPanel
                    key={f.id}
                    findingId={f.id}
                    canEdit={false}
                  />
                </div>
              )}
            </div>

            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Developer response 🔒
              </div>
              {f.check_status ? (
                <>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-600 text-xs font-bold text-white">
                      {devInitials}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
                      {f.check_by_name || "Developer"}
                    </span>
                    <span className="text-xs text-slate-500">
                      · {timeAgo(dateOf(f.check_at))}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm text-slate-800">
                    {`Status: ${f.check_status}`}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-slate-500">
                  No developer response yet.
                </p>
              )}
            </div>
          </div>

          {status.key === "ready" && f.reported_by_role === "Eksternal" && (
            <p className="border-t border-slate-200 bg-white p-4 text-center text-sm text-slate-500">
              Waiting for reporter.
            </p>
          )}
          {/* Tester menutup laporan pelapor: sudah dibereskan QA, atau bukan bug. */}
          {f.reported_by_role === "Eksternal" &&
            canTest &&
            status.key !== "closed" && (
              <div className="border-t border-slate-200 bg-white p-4">
                {closing ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { value: "OK", label: "Fixed by QA" },
                        { value: "Diluar Lingkup", label: "Not a bug" },
                      ].map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          aria-pressed={closeAs === o.value}
                          onClick={() => setCloseAs(o.value)}
                          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                            closeAs === o.value
                              ? "border-blue-500 bg-blue-50 text-blue-700"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                    <Textarea
                      rows={2}
                      value={closeReason}
                      onChange={(e) => setCloseReason(e.target.value)}
                      placeholder="Reason (optional, visible to the reporter)"
                    />
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => setClosing(false)}
                        disabled={busy}
                      >
                        Cancel
                      </Button>
                      <Button
                        className="flex-1"
                        disabled={busy}
                        onClick={async () => {
                          await retest(closeAs, closeReason);
                          setClosing(false);
                          setCloseAs("OK");
                          setCloseReason("");
                        }}
                      >
                        Close report
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setClosing(true)}
                  >
                    Close report
                  </Button>
                )}
              </div>
            )}
          {status.key === "ready" &&
            canRetest &&
            f.reported_by_role !== "Eksternal" && (
              <div className="sticky bottom-0 max-h-[70dvh] overflow-y-auto border-t border-slate-200 bg-white p-4">
                <RetestActions key={f.id} busy={busy} onRetest={retest} />
              </div>
            )}
        </>
      )}
    </div>
  );
}
