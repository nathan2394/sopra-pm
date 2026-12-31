import { toast } from "sonner";
import ChatWidget from "@/components/chat/ChatWidget";
import { addExternalNote, fetchExternalAttachmentUrl } from "@/lib/externalApi";
import { sendFilesToChat } from "@/components/external/uploadFiles";

/**
 * Chat pelapor dengan tim di portal. findings: laporan milik sendiri.
 * Di HP dibuka dari tombol di header (open/onOpenChange) sebagai layar penuh.
 */
export default function ReporterChat({
  me,
  findings,
  onSaved,
  onOpen,
  mobile,
  open,
  onOpenChange,
  onUnreadChange,
  hidden,
}) {
  if (!me?.id) return null;

  const send = async (finding, text) => {
    try {
      await addExternalNote(finding.id, text);
      await onSaved();
      return true;
    } catch (error) {
      toast.error(
        error?.response?.data?.detail || "Could not send the message.",
      );
      return false;
    }
  };

  const attach = async (finding, files) => {
    const { detail, failed } = await sendFilesToChat(finding.id, files).catch(
      () => ({
        detail: null,
        failed: [{ name: "", message: "Could not send." }],
      }),
    );
    failed.forEach((f) =>
      toast.error(f.name || "Upload", { description: f.message }),
    );
    if (detail) await onSaved();
  };

  return (
    <ChatWidget
      findings={findings}
      side="reporter"
      includeEmpty
      metaOf={(f) => [f.bug_ref, f.project_name, f.status]}
      onSend={send}
      onAttach={attach}
      loadFile={fetchExternalAttachmentUrl}
      onOpenTicket={(f) => onOpen(f.id)}
      storageKey={`sopra_ext_chat_${me.id}`}
      mobile={mobile}
      open={open}
      onOpenChange={onOpenChange}
      onUnreadChange={onUnreadChange}
      hidden={hidden}
    />
  );
}
