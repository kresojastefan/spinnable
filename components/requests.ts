import type { ItemView } from "@/lib/types";

/** Sends JSON and returns the answer, or throws an Error whose message can be shown. */
export async function sendJson<T>(method: string, url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .catch(() => { throw new Error("Couldn't reach the site. Check that it's still running and try again."); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? "That didn't save. Try again.");
  return result;
}

/** Answers with what deleted models cost in all. */
export const deleteModel = (id: string) => sendJson<{ pastCost: number }>("DELETE", `/api/models/${id}`, {});

export const moveModel = (id: string, project: string | null) => sendJson<ItemView>("PATCH", `/api/models/${id}`, { project });
