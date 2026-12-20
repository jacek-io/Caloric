"use client";

async function draw(file: Blob, maxEdge: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/**
 * Downscale before upload (phone photos are 3–12 MB) and make a small thumbnail for the log.
 * Throws if the browser cannot decode the file (for example HEIC outside Safari).
 */
export async function preparePhoto(file: File): Promise<{ upload: Blob; preview: string; thumbnail: string }> {
  const large = await draw(file, 1280);
  const upload = await new Promise<Blob>((resolve, reject) =>
    large.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.82),
  );
  const small = await draw(upload, 160);
  return {
    upload,
    preview: large.toDataURL("image/jpeg", 0.82),
    thumbnail: small.toDataURL("image/jpeg", 0.7),
  };
}
