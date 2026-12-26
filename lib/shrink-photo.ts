import { MAX_PHOTO_BYTES } from "./types";

const MAX_SIDE = 1600;

/**
 * Redraws the photo at a sensible size. That keeps uploads small and drops
 * hidden details such as where the photo was taken.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This browser can't open that file. Use a JPG or PNG photo.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const encode = (type: string, quality?: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  // PNG keeps a cut-out background transparent, which helps the 3D step.
  const keepPng = file.type === "image/png" || (file.type !== "image/jpeg" && isSeeThrough(context));
  const png = keepPng ? await encode("image/png") : null;
  // JPG has no transparency and would turn it black, which hides dark objects.
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const result = png && png.size <= MAX_PHOTO_BYTES ? png : await encode("image/jpeg", 0.9);
  if (!result) throw new Error("That photo couldn't be prepared. Try a different one.");
  return result;
}

function isSeeThrough(context: CanvasRenderingContext2D) {
  const { data } = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}
