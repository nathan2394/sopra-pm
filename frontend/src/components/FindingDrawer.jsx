import { useState } from "react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Lock, Trash } from "@phosphor-icons/react";
import AttachmentPanel from "@/components/AttachmentPanel";
import AskReporter, { canAskReporter } from "@/components/AskReporter";
import {
  QA_CHECK_STATUSES,
  envLabel,
  QA_KATEGORI,
  QA_KATEGORI_LABEL,
  QA_KATEGORI_SEVERITY,
  QA_KATEGORI_TONE,
  QA_RETEST_STATUSES,
  QA_TONE,
  qaCanRetest,
  isAdminRole,
} from "@/lib/constants";
import { buildTimeline, formatStamp, statusOf } from "@/lib/qaScore";
import { useAuth } from "@/lib/AuthContext";

const fmt = (iso) => (iso ? formatStamp(iso).replace("\n", " ") : "—");
const fmtDate = (date) =>
  date ? formatStamp(date.toISOString()).replace("\n", " ") : "—";
const selectCls =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";
const labelCls = "mb-1 block text-xs text-slate-500";
const DOT = {
  red: "border-red-500",
  green: "border-green-500",
  orange: "border-orange-500",
  blue: "border-blue-500",
};

function Pill({ tone, children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        QA_TONE[tone] || QA_TONE.gray
      }`}
    >
      {children}
    </span>
  );
}

function SectionTitle({ children, locked }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
      {children}
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal ${
          locked ? "bg-slate-100 text-slate-500" : "bg-blue-50 text-blue-700"
        }`}
      >
        {locked && <Lock size={10} />}
        {locked ? "read only" : "editable"}
      </span>
    </div>
  );
}

function LockedBox({ children }) {
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-800">
      {children}
    </div>
  );
}

function ReadField({ label, children }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="whitespace-pre-line">{children || "—"}</div>
    </div>
  );
}

function ViewBody({
  finding,
  no,
  canTester,
  canDev,
  userName,
  onPatch,
  onAskReporter,
  onDelete,
  actorId,
  onAttachmentsChanged,
  onClose,
}) {
  const [title, setTitle] = useState(finding.title || "");
  const [description, setDescription] = useState(finding.description || "");
  const [kategori, setKategori] = useState(finding.kategori);
  const [retestStatus, setRetestStatus] = useState(finding.retest_status);
  const [retestNote, setRetestNote] = useState(finding.retest_note || "");
  const [checkStatus, setCheckStatus] = useState(
    finding.check_status || "In progress",
  );
  const [checkNote, setCheckNote] = useState(finding.check_note || "");
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const canRetest = qaCanRetest(user?.role);
  const canEditTest = canTester && !isAdminRole(user?.role);
  const status = statusOf(finding);
  const timeline = buildTimeline(finding);

  const diffs = [
    ["title", title, finding.title || ""],
    ["description", description, finding.description || ""],
    ["kategori", kategori, finding.kategori],
    ["retest_status", retestStatus, finding.retest_status],
    ["retest_note", retestNote, finding.retest_note || ""],
  ].filter(([, next, current]) => next !== current);
  const testerDirty = canTester && diffs.length > 0;

  const saveTester = async () => {
    if (!diffs.length) return;
    const payload = {};
    const undo = {};
    diffs.forEach(([key, next, current]) => {
      payload[key] = next;
      undo[key] = current;
    });
    if (
      (payload.title !== undefined && !payload.title.trim()) ||
      (payload.description !== undefined && !payload.description.trim())
    ) {
      toast.error("Menu and Finding log cannot be empty.");
      return;
    }
    if (payload.kategori) {
      payload.severity = QA_KATEGORI_SEVERITY[payload.kategori];
      undo.severity = QA_KATEGORI_SEVERITY[undo.kategori];
    }
    setBusy(true);
    await onPatch(finding, payload, `Finding ${no} updated`, undo);
    setBusy(false);
  };

  // The saved status is always the one picked in the dropdown. Done is re-sent
  // even when unchanged so the stamp moves past a NOK retest.
  const saveDev = async () => {
    const send = checkStatus === "Done";
    const noteChanged = checkNote !== (finding.check_note || "");
    const payload = {};
    if (send || checkStatus !== (finding.check_status || ""))
      payload.check_status = checkStatus;
    if (noteChanged) payload.check_note = checkNote;
    if (!Object.keys(payload).length) {
      toast("No changes.");
      return;
    }
    setBusy(true);
    await onPatch(
      finding,
      payload,
      send ? `Finding ${no} sent to retest` : "Check status saved",
    );
    setBusy(false);
  };

  return (
    <>
      <SheetHeader className="border-b border-slate-200 px-4 py-3 text-left">
        <SheetDescription className="text-xs text-slate-500">
          Finding #{no} · {envLabel(finding.environment)} · created{" "}
          {fmt(finding.created_at || finding.found_at)} by{" "}
          {finding.reported_by_name || "—"}
          {finding.reported_by_role && ` (${finding.reported_by_role})`}
        </SheetDescription>
        <SheetTitle className="text-lg font-semibold text-slate-900">
          {finding.title}
        </SheetTitle>
        <div className="flex flex-wrap gap-1.5">
          <Pill tone={status.tone}>● {status.label}</Pill>
          <Pill tone={QA_KATEGORI_TONE[finding.kategori]}>
            {QA_KATEGORI_LABEL[finding.kategori] || finding.kategori}
          </Pill>
        </div>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        <section>
          <SectionTitle locked={!canEditTest}>Testing · Tester</SectionTitle>
          {canEditTest ? (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Menu</label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  data-testid={`qa-menu-${no}`}
                />
              </div>
              <div>
                <label className={labelCls}>Finding log</label>
                <Textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  data-testid={`qa-log-${no}`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Category</label>
                  <select
                    className={selectCls}
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value)}
                    data-testid={`qa-kategori-${no}`}
                  >
                    {QA_KATEGORI.map((item) => (
                      <option key={item} value={item}>
                        {QA_KATEGORI_LABEL[item] || item}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Retest status</label>
                  <select
                    className={selectCls}
                    value={retestStatus}
                    onChange={(e) => setRetestStatus(e.target.value)}
                    data-testid={`qa-retest-${no}`}
                    disabled={!canRetest}
                  >
                    {QA_RETEST_STATUSES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls}>Retest note</label>
                <Textarea
                  rows={3}
                  value={retestNote}
                  onChange={(e) => setRetestNote(e.target.value)}
                  disabled={!canRetest}
                />
              </div>
              <div className="text-xs text-slate-500">
                Retested by: {finding.retest_by_name || "—"} ·{" "}
                {fmt(finding.retest_at)}
              </div>
              {!canRetest && (
                <p className="text-sm text-amber-700">
                  Only QA can retest.
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button onClick={saveTester} disabled={!testerDirty || busy}>
                  Save changes
                </Button>
              </div>
            </div>
          ) : (
            <LockedBox>
              <ReadField label="Finding log">{finding.description}</ReadField>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-slate-500">Retest status</div>
                  <Pill
                    tone={
                      finding.retest_status === "OK"
                        ? "green"
                        : finding.retest_status === "NOK"
                          ? "red"
                          : "gray"
                    }
                  >
                    {finding.retest_status}
                  </Pill>
                </div>
                <ReadField label="Retested by">
                  {finding.retest_by_name
                    ? `${finding.retest_by_name} · ${fmt(finding.retest_at)}`
                    : ""}
                </ReadField>
              </div>
              <ReadField label="Retest note">
                {finding.retest_note}
              </ReadField>
            </LockedBox>
          )}
        </section>

        <section>
          <SectionTitle locked={!canDev}>
            Follow-up · Developer
          </SectionTitle>
          {canDev ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Check status</label>
                  <select
                    className={selectCls}
                    value={checkStatus}
                    onChange={(e) => setCheckStatus(e.target.value)}
                    data-testid={`qa-check-${no}`}
                  >
                    {QA_CHECK_STATUSES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Pick Done when the fix is ready for QA retest.
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Developer</label>
                  <div className="pt-2 text-sm text-slate-800">
                    {userName || "—"} (auto)
                  </div>
                </div>
              </div>
              <div>
                <label className={labelCls}>Check note</label>
                <Textarea
                  rows={4}
                  value={checkNote}
                  onChange={(e) => setCheckNote(e.target.value)}
                  data-testid={`qa-note-${no}`}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button onClick={saveDev} disabled={busy}>
                  {checkStatus === "Done" ? "Send to retest →" : "Save"}
                </Button>
              </div>
            </div>
          ) : (
            <LockedBox>
              <div className="grid grid-cols-2 gap-3">
                <ReadField label="Developer">{finding.check_by_name}</ReadField>
                <div>
                  <div className="text-xs text-slate-500">Check status</div>
                  {finding.check_status ? (
                    <Pill
                      tone={
                        finding.check_status === "Done" ? "green" : "orange"
                      }
                    >
                      ● {finding.check_status}
                    </Pill>
                  ) : (
                    <span className="text-sm text-slate-500">
                      Waiting for developer
                    </span>
                  )}
                </div>
              </div>
              <ReadField label="Check note">
                {finding.check_note}
              </ReadField>
            </LockedBox>
          )}
        </section>

        {canAskReporter(finding, user?.role) && (
          <AskReporter finding={finding} onAsk={onAskReporter} />
        )}

        <section>
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Attachments
          </div>
          <AttachmentPanel
            findingId={finding.id}
            canEdit={canTester}
            actorId={actorId}
            onChanged={onAttachmentsChanged}
          />
        </section>

        <section>
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            History
          </div>
          <ol className="space-y-3">
            {timeline.map((event) => (
              <li key={event.key} className="flex gap-3">
                <span
                  className={`mt-1 h-3 w-3 flex-none rounded-full border-2 bg-white ${DOT[event.tone] || DOT.blue}`}
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">
                    {event.label}
                  </div>
                  <div className="text-xs text-slate-500">
                    {event.by || "—"} · {fmtDate(event.at)}
                  </div>
                  {event.note && (
                    <div className="mt-1 inline-block rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
                      “{event.note}”
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <SheetFooter className="flex-row items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 sm:justify-between">
        {canTester ? (
          <Button
            variant="outline"
            className="text-red-600 hover:text-red-700"
            onClick={() => onDelete(finding)}
          >
            <Trash size={14} /> Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}

function NewBody({
  newRow,
  setNewRow,
  newRowError,
  onSaveNew,
  onClose,
  userName,
  userRole,
  actorId,
  pendingFiles,
  setPendingFiles,
}) {
  // Saving while an image is still being compressed would leave it behind.
  const [attaching, setAttaching] = useState(false);
  return (
    <>
      <SheetHeader className="border-b border-slate-200 px-4 py-3 text-left">
        <SheetTitle className="text-lg font-semibold text-slate-900">
          Add finding
        </SheetTitle>
        <SheetDescription className="text-xs text-slate-500">
          PIC {userName || "—"} · {userRole || "—"}
        </SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <label className={labelCls}>Menu</label>
          <Input
            autoFocus
            value={newRow.title}
            onChange={(e) =>
              setNewRow((c) => ({ ...c, title: e.target.value }))
            }
            placeholder="e.g. Purchase Order - Edit form"
            data-testid="qa-draft-menu"
          />
        </div>
        <div>
          <label className={labelCls}>Finding log</label>
          <Textarea
            rows={7}
            value={newRow.description}
            onChange={(e) =>
              setNewRow((c) => ({ ...c, description: e.target.value }))
            }
            placeholder="Describe the steps, the actual result and the expected result"
            data-testid="qa-draft-log"
          />
        </div>
        <div>
          <label className={labelCls}>Category</label>
          <select
            className={selectCls}
            value={newRow.kategori}
            onChange={(e) =>
              setNewRow((c) => ({ ...c, kategori: e.target.value }))
            }
            data-testid="qa-draft-kategori"
          >
            {QA_KATEGORI.map((item) => (
              <option key={item} value={item}>
                {QA_KATEGORI_LABEL[item] || item}
              </option>
            ))}
          </select>
        </div>
        {newRowError && (
          <p className="text-xs text-red-600">
            Menu and Finding log are required.
          </p>
        )}
        <div>
          <label className={labelCls}>Attachments</label>
          <AttachmentPanel
            canEdit
            actorId={actorId}
            pending={pendingFiles}
            onPendingChange={setPendingFiles}
            onBusyChange={setAttaching}
          />
        </div>
      </div>
      <SheetFooter className="flex-row items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 sm:justify-between">
        <Button
          variant="outline"
          onClick={onClose}
          data-testid="qa-draft-cancel"
        >
          Cancel
        </Button>
        <Button
          onClick={onSaveNew}
          disabled={attaching}
          data-testid="qa-draft-save"
        >
          Save finding
        </Button>
      </SheetFooter>
    </>
  );
}

export default function FindingDrawer(props) {
  const { mode, open, onClose, finding } = props;
  // Remount the form whenever the saved values change, so Undo refreshes it.
  const formKey = finding
    ? [
        finding.id,
        finding.title,
        finding.description,
        finding.kategori,
        finding.retest_status,
        finding.retest_note,
        finding.check_status,
        finding.check_note,
      ].join("|")
    : "none";
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-[560px]"
        data-testid="qa-drawer"
      >
        {mode === "new" && props.newRow ? (
          <NewBody
            newRow={props.newRow}
            setNewRow={props.setNewRow}
            newRowError={props.newRowError}
            onSaveNew={props.onSaveNew}
            onClose={onClose}
            userName={props.userName}
            userRole={props.userRole}
            actorId={props.actorId}
            pendingFiles={props.pendingFiles}
            setPendingFiles={props.setPendingFiles}
          />
        ) : finding ? (
          <ViewBody
            key={formKey}
            finding={finding}
            no={props.no}
            canTester={props.canTester}
            canDev={props.canDev}
            userName={props.userName}
            onPatch={props.onPatch}
            onAskReporter={props.onAskReporter}
            onDelete={props.onDelete}
            actorId={props.actorId}
            onAttachmentsChanged={props.onAttachmentsChanged}
            onClose={onClose}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
