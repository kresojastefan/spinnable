import { getFile } from "@/lib/generator";
import { getItem } from "@/lib/store";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const item = await getItem((await params).id);
  const file = item && (await getFile(item));
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file), {
    headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "public, max-age=3600" },
  });
}
