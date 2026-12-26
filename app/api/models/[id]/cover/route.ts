import { viewItem } from "@/lib/generator";
import { getItem, getCover, saveCover } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

const MAX_BYTES = 4_000_000;

/** Browsers save WebP, or PNG where they can't. */
function imageType(bytes: Buffer) {
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (bytes.toString("latin1", 1, 4) === "PNG") return "image/png";
  return null;
}

/** The picture of the finished model on its tile. */
export async function GET(_: Request, { params }: Context) {
  const item = await getItem((await params).id);
  const cover = item && (await getCover(item));
  const type = cover && imageType(cover);
  if (!type) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(cover), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}

/** The dashboard takes the picture once and hands it in here. */
export async function PUT(request: Request, { params }: Context) {
  const item = await getItem((await params).id);
  if (!item) return Response.json({ error: "This model doesn't exist." }, { status: 404 });
  if (!(Number(request.headers.get("content-length")) <= MAX_BYTES)) return Response.json({ error: "That picture is too large." }, { status: 413 });
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES || !imageType(bytes)) return Response.json({ error: "Send a WebP or PNG picture." }, { status: 415 });
  const saved = await saveCover(item.id, bytes);
  return saved ? Response.json(await viewItem(saved)) : Response.json({ error: "This model doesn't exist." }, { status: 404 });
}
