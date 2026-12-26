import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Result } from "./types";

/**
 * Everything lives under DATA_DIR (default .data/). Each item has a folder in items/ with
 * item.json, the photo, model.glb and the cover picture for its tile. projects.json lists the
 * project names, so a project can be empty. Local disk only, so it can't run on serverless hosts as it is.
 */
export type Item = {
  id: string;
  name: string;
  project?: string;
  createdAt: number;
  photoType: string;
  /** False when the GPU makes this one. Missing on items from before it existed. */
  sample?: boolean;
  result?: Result;
  cover?: boolean;
  error?: string;
};

const data = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || ".data");
const root = path.join(data, "items");
const projectsFile = path.join(data, "projects.json");
const pastCostFile = path.join(data, "past-cost.json");
const ID = /^[a-z0-9]{16}$/;

function assertLocal() {
  if (process.env.VERCEL) throw new Error("Models are saved on disk, which Vercel doesn't keep. Change lib/store.ts first.");
}

/** Writes next to the target and then swaps it in, so readers never see half a file. */
async function writeWhole(file: string, data: string | Buffer) {
  const draft = `${file}.${randomBytes(4).toString("hex")}`;
  await writeFile(draft, data);
  await rename(draft, file);
}

async function readOrNull(file: string) {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function createItem(name: string, project: string | null, photo: Buffer, photoType: string, sample: boolean): Promise<Item> {
  assertLocal();
  if (project) project = await ensureProject(project);
  const item: Item = { id: randomBytes(8).toString("hex"), name, ...(project && { project }), createdAt: Date.now(), photoType, sample };
  const dir = path.join(root, item.id);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "photo"), photo);
  await saveItem(item);
  return item;
}

export async function getItem(id: string): Promise<Item | null> {
  if (!ID.test(id)) return null;
  const raw = await readOrNull(path.join(root, id, "item.json"));
  return raw && JSON.parse(raw.toString());
}

export const saveItem = (item: Item) => writeWhole(path.join(root, item.id, "item.json"), JSON.stringify(item));

/** Renames or moves an item. Reads it again first, so a result saved meanwhile isn't lost. */
export async function updateItem(id: string, change: { name?: string; project?: string | null }) {
  if (change.project && (await getItem(id))) change = { ...change, project: await ensureProject(change.project) };
  const item = await getItem(id);
  if (!item) return null;
  if (change.name !== undefined) item.name = change.name;
  if (change.project !== undefined) {
    if (change.project) item.project = change.project;
    else delete item.project;
  }
  await saveItem(item);
  return item;
}

export const saveModel = (item: Item, model: Buffer) => writeWhole(path.join(root, item.id, "model.glb"), model);

export const getModel = (item: Item) => readOrNull(path.join(root, item.id, "model.glb"));

export const getCover = (item: Item) => readOrNull(path.join(root, item.id, "cover"));

export async function saveCover(id: string, cover: Buffer) {
  await writeWhole(path.join(root, id, "cover"), cover);
  const item = await getItem(id);
  if (!item) return null;
  item.cover = true;
  await saveItem(item);
  return item;
}

export const getPhoto = (item: Item) => readOrNull(path.join(root, item.id, "photo"));

/** Dollars spent on runs whose models have since been deleted, so the total stays right. */
export async function getPastCost(): Promise<number> {
  const raw = await readOrNull(pastCostFile);
  return raw ? JSON.parse(raw.toString()) : 0;
}

/** Deletes an item and its files for good, and remembers what it cost. */
export const deleteItem = (item: Item, cost: number) => inTurn(async () => {
  if (!(await getItem(item.id))) return; // already gone, so don't count it twice
  await rm(path.join(root, item.id), { recursive: true });
  if (cost > 0) await writeWhole(pastCostFile, JSON.stringify((await getPastCost()) + cost));
});

/** Every item, newest first. */
export async function listItems(): Promise<Item[]> {
  const ids = await readdir(root).catch(() => [] as string[]);
  const items = await Promise.all(ids.map(getItem));
  return items.filter((item) => item !== null).sort((a, b) => b.createdAt - a.createdAt);
}

const sameName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "accent" }) === 0;

// Changes to the project list wait for each other, so none is lost.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = queue.then(work);
  queue = turn.catch(() => {});
  return turn;
}

/** The saved names, plus any that only appear on items. */
async function readProjects() {
  const raw = await readOrNull(projectsFile);
  const saved: string[] = raw ? JSON.parse(raw.toString()) : [];
  return [...new Set([...saved, ...(await listItems()).flatMap((item) => item.project ?? [])])];
}

async function saveProjects(names: string[]) {
  await mkdir(data, { recursive: true });
  await writeWhole(projectsFile, JSON.stringify(names));
}

/** Also saves names that were only on items, so a project outlives its last model. */
export const listProjects = () => inTurn(async () => {
  const names = await readProjects();
  if (names.length) await saveProjects(names);
  return names;
});

/** The project with this name, ignoring capitals. Makes it if there is none. */
const ensureProject = (name: string) => inTurn(async () => {
  const names = await readProjects();
  const known = names.find((other) => sameName(other, name));
  await saveProjects(known ? names : [...names, name]);
  return known ?? name;
});

/** False when the name is taken. */
export const addProject = (name: string) => inTurn(async () => {
  const names = await readProjects();
  if (names.some((other) => sameName(other, name))) return false;
  await saveProjects([...names, name]);
  return true;
});

async function moveAll(from: string, to: string | null) {
  for (const { id, project } of await listItems()) {
    if (project !== from) continue;
    const item = await getItem(id);
    if (!item) continue;
    if (to) item.project = to;
    else delete item.project;
    await saveItem(item);
  }
}

export const renameProject = (from: string, to: string) => inTurn(async () => {
  const names = await readProjects();
  if (!names.includes(from)) return "missing";
  if (names.some((other) => other !== from && sameName(other, to))) return "taken";
  await moveAll(from, to);
  await saveProjects(names.map((other) => (other === from ? to : other)));
  return "ok";
});

/** Its items stay, without a project. False when there is no such project. */
export const deleteProject = (name: string) => inTurn(async () => {
  const names = await readProjects();
  if (!names.includes(name)) return false;
  await moveAll(name, null);
  await saveProjects(names.filter((other) => other !== name));
  return true;
});
