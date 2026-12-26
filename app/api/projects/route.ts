import { viewItem } from "@/lib/generator";
import { addProject, deleteProject, listItems, listProjects, renameProject } from "@/lib/store";
import { cleanProject } from "@/lib/types";

const fail = (status: number, error: string) => Response.json({ error }, { status });
const taken = (name: string) => fail(409, `There's already a project called ${name}.`);
const missing = () => fail(404, "This project doesn't exist.");

/** Every change answers with the whole library, since it can touch many models. */
const library = async () => Response.json({ projects: await listProjects(), items: await Promise.all((await listItems()).map(viewItem)) });

async function names(request: Request) {
  const body = await request.json().catch(() => null);
  return { name: cleanProject(body?.name), to: cleanProject(body?.to) };
}

/** Body: { name } */
export async function POST(request: Request) {
  const { name } = await names(request);
  if (!name) return fail(400, "Give the project a name.");
  return (await addProject(name)) ? library() : taken(name);
}

/** Renames a project and moves its models along. Body: { name, to } */
export async function PATCH(request: Request) {
  const { name, to } = await names(request);
  if (!name || !to) return fail(400, "Give the project a name.");
  const result = await renameProject(name, to);
  return result === "ok" ? library() : result === "taken" ? taken(to) : missing();
}

/** Deletes a project. Its models stay, without a project. Body: { name } */
export async function DELETE(request: Request) {
  const { name } = await names(request);
  return name && (await deleteProject(name)) ? library() : missing();
}
