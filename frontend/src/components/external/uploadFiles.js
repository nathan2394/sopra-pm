import { compressImages } from "@/lib/compressImage";
import { addExternalNote, uploadExternalAttachments } from "@/lib/externalApi";
import { fileLine } from "@/components/chat/ChatBody";

// Batas per temuan di API (MaxAttachmentsPerFinding).
export const MAX_FILES = 10;

export const ACCEPT =
  "image/png,image/jpeg,image/gif,image/webp,application/pdf";

/**
 * Satu file per permintaan. API menyimpan file satu per satu, jadi dengan satu
 * permintaan gabungan, file yang sudah tersimpan akan ganda saat dicoba ulang.
 * Mengembalikan daftar file yang gagal: [{ name, message }].
 */
export async function uploadFiles(findingId, files) {
  const failed = [];
  for (const file of files) {
    try {
      await uploadExternalAttachments(findingId, await compressImages([file]));
    } catch (err) {
      const detail = err?.response?.data?.detail;
      failed.push({
        name: file.name,
        message: typeof detail === "string" ? detail : "Upload failed.",
      });
    }
  }
  return failed;
}

/**
 * Pelapor mengirim file lewat chat: file disimpan sebagai lampiran temuan, lalu
 * satu pesan berisi "📎 nama (#id)" per file supaya tampil di percakapan.
 * Mengembalikan { detail, failed }; detail null bila tidak ada file yang tersimpan.
 */
export async function sendFilesToChat(findingId, files) {
  const failed = [];
  const saved = [];
  for (const file of files) {
    try {
      const rows = await uploadExternalAttachments(
        findingId,
        await compressImages([file]),
      );
      saved.push(...rows);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      failed.push({
        name: file.name,
        message: typeof detail === "string" ? detail : "Upload failed.",
      });
    }
  }
  if (!saved.length) return { detail: null, failed };
  const detail = await addExternalNote(
    findingId,
    saved.map(fileLine).join("\n"),
  );
  return { detail, failed };
}
