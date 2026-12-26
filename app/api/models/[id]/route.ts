import { isPending, runCost } from "@/lib/figures";
import { viewItem } from "@/lib/generator";
import { deleteItem, getItem, getPastCost, updateItem } from "@/lib/store";
import { cleanProject, MAX_NAME } from "@/lib/types";

type Context = { params: Promise<{ id: string }> };
const missing = () => Response.json({ error: "This model doesn't exist." }, { status: 404 });

export async function GET(_: Request, { params }: Context) {
  const item = await getItem((await params).id);
  if (!item) return missing();
  return Response.json(await viewItem(item), { headers: { "Cache-Control": "no-store" } });
}

/** Renames a model or moves it to another project. Body: { name?, project? } */
export async function PATCH(request: Request, { params }: Context) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ error: "Send JSON with a name or a project." }, { status: 400 });
  const change: { name?: string; project?: string | null } = {};
  if ("name" in body) change.name = String(body.name ?? "").trim().slice(0, MAX_NAME) || "Mystery object";
  if ("project" in body) change.project = cleanProject(body.project);
  const item = await updateItem((await params).id, change);
  return item ? Response.json(await viewItem(item)) : missing();
}

/** Deletes a model for good. One that is still being made can't be, since its GPU run is already under way. */
export async function DELETE(_: Request, { params }: Context) {
  const item = await getItem((await params).id);
  if (!item) return missing();
  const view = await viewItem(item);
  if (isPending(view)) return Response.json({ error: `${item.name} is still being made. Delete it once it's done.` }, { status: 409 });
  await deleteItem(item, runCost(view));
  return Response.json({ pastCost: await getPastCost() });
}
