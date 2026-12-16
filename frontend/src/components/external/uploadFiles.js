import { compressImages } from "@/lib/compressImage";
import { uploadExternalAttachments } from "@/lib/externalApi";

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
