import { gpuConnected, startBuild, viewItem } from "@/lib/generator";
import { createItem, listItems } from "@/lib/store";
import { cleanProject, MAX_NAME, MAX_PHOTO_BYTES } from "@/lib/types";

const fail = (status: number, error: string) => Response.json({ error }, { status });

/** Trust the bytes, not the file name or the type the browser claims. */
function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}

/** Everything made so far. */
export async function GET() {
  return Response.json(await Promise.all((await listItems()).map(viewItem)), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_PHOTO_BYTES + 10_000) return fail(413, "That photo is too large. Try a smaller one.");

  const form = await request.formData().catch(() => null);
  const photo = form?.get("photo");
  if (!(photo instanceof File)) return fail(400, "No photo arrived. Choose one and try again.");
  if (photo.size > MAX_PHOTO_BYTES) return fail(413, "That photo is too large. Try a smaller one.");

  const bytes = Buffer.from(await photo.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return fail(415, "That file isn't a photo we can read. Use a JPG or PNG.");

  const name = String(form?.get("name") ?? "").trim().slice(0, MAX_NAME) || "Mystery object";
  const item = await startBuild(await createItem(name, cleanProject(form?.get("project")), bytes, type, !gpuConnected()), bytes);
  return Response.json(await viewItem(item), { status: 201 });
}
