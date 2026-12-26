import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isGlb, readStats } from "./glb";
import { SAMPLE_STATS } from "./sample-stats";
import { getModel, saveItem, saveModel, type Item } from "./store";
import type { ItemView, Stage } from "./types";
import { getResult, getStatus, gpuConnected, submit } from "./verda";

export { gpuConnected };

const GAVE_UP_MS = 35 * 60_000; // Verda drops queued photos after 30 minutes
const GENERIC = "The GPU couldn't build this one. Try again, or use a different photo.";

/** Sends the photo to the GPU. Without a GPU connected, the item gets the sample model. */
export async function startBuild(item: Item, photo: Buffer): Promise<Item> {
  if (item.sample) return item;
  try {
    await submit(item.id, photo, item.photoType);
    return item;
  } catch (error) {
    console.error("Couldn't send the photo to Verda:", error);
    return fail(item, "The photo couldn't be sent to the GPU. Try again in a minute.");
  }
}

async function fail(item: Item, error: string) {
  const failed = { ...item, error };
  await saveItem(failed);
  return failed;
}

async function collect(item: Item): Promise<Item> {
  const response = await getResult(item.id);
  if (!response.ok) {
    const body = await response.text();
    console.error(`Run ${item.id} failed with ${response.status}: ${body.slice(0, 300)}`);
    // 422 is the GPU service saying what's wrong with the photo
    const reason = response.status === 422 ? parseError(body) : null;
    return fail(item, reason ?? GENERIC);
  }
  const file = Buffer.from(await response.arrayBuffer());
  if (!isGlb(file)) {
    console.error(`Run ${item.id} returned ${file.length} bytes that aren't a whole 3D file`);
    return fail(item, GENERIC);
  }
  await saveModel(item, file);
  const done = { ...item, result: { stats: readStats(file), fileBytes: file.length } };
  await saveItem(done);
  return done;
}

function parseError(body: string): string | null {
  try {
    return String(JSON.parse(body).error ?? "") || null;
  } catch {
    return null;
  }
}

type Progress = { item: Item; stage: Stage };

async function check(item: Item): Promise<Progress> {
  try {
    const status = await getStatus(item.id);
    if (status === "Completed" || status === "Error") {
      const settled = await collect(item);
      return { item: settled, stage: settled.error ? "failed" : "ready" };
    }
    if (status === "Inference") return { item, stage: "building" };
  } catch (error) {
    // A hiccup isn't a failed run. The next check tries again.
    console.error(`Couldn't check run ${item.id}:`, error);
  }
  if (Date.now() - item.createdAt > GAVE_UP_MS) {
    return { item: await fail(item, "This took too long, so it was stopped. Try again."), stage: "failed" };
  }
  return { item, stage: "waking" };
}

// Several open tabs share one check, so a result is only downloaded once.
const checks = new Map<string, Promise<Progress>>();

async function progress(item: Item): Promise<Progress> {
  if (item.error) return { item, stage: "failed" };
  if (item.result) return { item, stage: "ready" };
  if (item.sample ?? true) {
    const elapsed = Date.now() - item.createdAt;
    return { item, stage: elapsed < 4_000 ? "waking" : elapsed < 12_000 ? "building" : "ready" };
  }
  let running = checks.get(item.id);
  if (!running) {
    running = check(item).finally(() => checks.delete(item.id));
    checks.set(item.id, running);
  }
  return running;
}

const readSample = () => readFile(path.join(process.cwd(), "public", "sample.glb"));

export async function getFile(item: Item) {
  if (!(item.sample ?? true)) return getModel(item);
  return (await progress(item)).stage === "ready" ? readSample() : null;
}

export async function viewItem(start: Item): Promise<ItemView> {
  const { item, stage } = await progress(start);
  const sample = item.sample ?? true;
  return {
    id: item.id,
    name: item.name,
    project: item.project ?? null,
    createdAt: item.createdAt,
    stage,
    sample,
    error: item.error ?? null,
    cover: item.cover ?? false,
    result: stage !== "ready" ? null : sample ? { stats: SAMPLE_STATS, fileBytes: 6_400_000 } : (item.result ?? null),
  };
}
