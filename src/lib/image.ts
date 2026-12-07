/**
 * Client-side image resizing for avatars (§7.9 User Profile).
 *
 * Local mode stores the avatar as a data URL. Server mode uploads it to the
 * home server instead (`sync/avatar.ts`), where the brief caps it at 512 px.
 * Either way the phone photo is cropped square and resized here first, so the
 * database and the server never hold a multi-megabyte photo.
 */
const LOCAL_AVATAR_SIZE = 256;

/** The brief's server avatar cap (was 2 MB of raw bytes before resizing). */
const SERVER_AVATAR_SIZE = 512;

async function drawSquare(file: File, size: number): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file");
  }

  const bitmap = await createImageBitmap(file);

  // Cover-crop to a square so avatars are never distorted.
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not process the image");

  context.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close();

  return canvas;
}

export async function resizeImageToDataUrl(file: File): Promise<string> {
  const canvas = await drawSquare(file, LOCAL_AVATAR_SIZE);
  // PNG keeps transparency; quality is irrelevant at this size.
  return canvas.toDataURL("image/png");
}

/** The square PNG the app uploads to the home server (≤ 512 px, §7.9). */
export async function resizeImageToBlob(file: File): Promise<Blob> {
  const canvas = await drawSquare(file, SERVER_AVATAR_SIZE);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
  if (!blob) throw new Error("Could not process the image");
  return blob;
}
