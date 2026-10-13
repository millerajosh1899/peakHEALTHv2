/**
 * Client-side image resizing for avatars (§7.9 User Profile).
 *
 * In local mode the avatar is stored as a data URL; in cloud mode it is uploaded
 * to the private `avatars` bucket. Either way it is resized to 256px first, so
 * the database and the bucket never hold a multi-megabyte phone photo.
 */
const AVATAR_SIZE = 256;

export async function resizeImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file");
  }

  const bitmap = await createImageBitmap(file);

  // Cover-crop to a square so avatars are never distorted.
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not process the image");

  context.drawImage(bitmap, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bitmap.close();

  // PNG keeps transparency; quality is irrelevant at this size.
  return canvas.toDataURL("image/png");
}
