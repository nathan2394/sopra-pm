import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CaretLeft, Check } from "@phosphor-icons/react";
import { askReporter, fetchQaFindings, updateQaFinding } from "@/lib/api";
import {
  envLabel,
  qaCanDev,
  qaCanRetest,
  QA_KATEGORI_LABEL,
  QA_KATEGORI_TONE,
  QA_TONE,
} from "@/lib/constants";
import { useAuth } from "@/lib/AuthContext";
import { dateOf } from "@/lib/qaScore";
import { Button } from "@/components/ui/button";
import { ticketStatus, timeAgo } from "@/components/mobile/ticketUi";
import { markSeen } from "@/components/mobile/ticketSeen";
import RetestActions from "@/components/mobile/RetestActions";
import AttachmentPanel from "@/components/AttachmentPanel";
import AskReporter, { canAskReporter } from "@/components/AskReporter";
import LogMessages, { splitLog } from "@/components/LogMessages";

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

  // Opening a ticket is what clears its "New" marker.
  useEffect(() => {
    if (f && user?.id) markSeen(user.id, f, isDev);
  }, [f?.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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
        toast.success("Question sent. Reporter notified on Telegram.");
      else
        toast.warning("Question saved. Please contact the reporter directly.");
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
  const current = STEP_INDEX[status.key];
  const devInitials = (f.check_by_name || "?")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex min-h-full flex-col" data-testid="mobile-ticket">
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

      <div className="flex-1 space-y-4 px-4 py-4">
        <div>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.pill}`}
          >
            ● {status.label}
          </span>
          <h2 className="mt-2 text-xl font-bold text-slate-900">{f.title}</h2>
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
            {splitLog(f.description).original}
          </p>
          <div className="mt-2">
            <LogMessages messages={splitLog(f.description).messages} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {fmt(f.created_at || f.found_at)}
            {f.attachment_count > 0
              ? ` · ${f.attachment_count} attachment${f.attachment_count > 1 ? "s" : ""}`
              : ""}
          </p>
          {f.attachment_count > 0 && (
            <div className="mt-3">
              {/* View only: tap a thumbnail to see it full size. */}
              <AttachmentPanel key={f.id} findingId={f.id} canEdit={false} />
            </div>
          )}
        </div>

        {canAskReporter(f, user?.role) && (
          <AskReporter
            key={f.id}
            finding={f}
            onAsk={ask}
            className="rounded-xl border border-slate-200 bg-white p-3"
          />
        )}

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
      {status.key === "ready" && canRetest && f.reported_by_role !== "Eksternal" && (
        <div className="sticky bottom-0 max-h-[70dvh] overflow-y-auto border-t border-slate-200 bg-white p-4">
          <RetestActions key={f.id} busy={busy} onRetest={retest} />
        </div>
      )}
    </div>
  );
}
