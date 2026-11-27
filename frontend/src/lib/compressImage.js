const COMPRESSIBLE = ["image/jpeg", "image/png", "image/webp"];
const MIN_BYTES = 500 * 1024;
const MAX_SIDE = 1600;
const QUALITY = 0.8;

/**
 * Shrinks one large image to a JPEG with its longest side at most MAX_SIDE.
 * Anything else (PDF, GIF, small images), and any failure, returns the original.
 */
async function compressImage(file) {
  if (!COMPRESSIBLE.includes(file.type) || file.size <= MIN_BYTES) return file;
  try {
    // "from-image" applies the EXIF rotation, so phone photos stay upright.
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    // JPEG has no transparency; without this, see-through areas turn black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;
    const name = `${(file.name || "gambar").replace(/\.[^.]*$/, "")}.jpg`;
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** One at a time, so several camera photos do not spike a phone's memory. */
export async function compressImages(files) {
  const result = [];
  for (const file of Array.from(files || [])) {
    result.push(await compressImage(file));
  }
  return result;
}
