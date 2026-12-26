import { getPhoto, getItem } from "@/lib/store";

/** The original photo. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const item = await getItem((await params).id);
  const photo = item && (await getPhoto(item));
  if (!item || !photo) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(photo), {
    headers: { "Content-Type": item.photoType, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
