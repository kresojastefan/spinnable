import { isPending, runCost, runSeconds } from "./figures";
import type { ItemView } from "./types";

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** "" is every model, UNSORTED is the ones with no project, anything else is a project name. */
export const UNSORTED = "_none";

export const STATUSES = { all: "All", ready: "Ready", making: "Making", failed: "Failed" } as const;
export type StatusFilter = keyof typeof STATUSES;

export const SORTS = {
  newest: "Newest first",
  oldest: "Oldest first",
  name: "Name, A to Z",
  slowest: "Slowest first",
  costliest: "Costliest first",
} as const;
export type Sort = keyof typeof SORTS;

export type View = "grid" | "list";

export type Query = { project: string; search: string; status: StatusFilter; sort: Sort; view: View };

export const DEFAULT_QUERY: Query = { project: "", search: "", status: "all", sort: "newest", view: "grid" };

export type Project = { name: string; count: number; /** A model with a picture to stand for it. */ cover: string | null };

/** Every project, A to Z. `names` adds the empty ones. */
export function projectsOf(items: ItemView[], names: string[]): Project[] {
  const projects = new Map<string, Project>(names.map((name) => [name, { name, count: 0, cover: null }]));
  for (const item of items) {
    if (!item.project) continue;
    const project = projects.get(item.project) ?? { name: item.project, count: 0, cover: null };
    project.count++;
    if (item.cover) project.cover ??= item.id;
    projects.set(item.project, project);
  }
  return [...projects.values()].sort((a, b) => byName.compare(a.name, b.name));
}

export const inProject = (item: ItemView, project: string) =>
  project === "" || (project === UNSORTED ? item.project === null : item.project === project);

export function matchesStatus(item: ItemView, status: StatusFilter) {
  if (status === "making") return isPending(item);
  return status === "all" || item.stage === status;
}

const compare: Record<Sort, (a: ItemView, b: ItemView) => number> = {
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  name: (a, b) => byName.compare(a.name, b.name),
  slowest: (a, b) => (runSeconds(b) ?? -1) - (runSeconds(a) ?? -1),
  costliest: (a, b) => runCost(b) - runCost(a),
};

/** The models in the chosen project before the search and status filter, for the counts. */
export const inScope = (items: ItemView[], query: Query) => items.filter((item) => inProject(item, query.project));

export function applyQuery(items: ItemView[], query: Query) {
  const words = query.search.toLowerCase().split(/\s+/).filter(Boolean);
  return inScope(items, query)
    .filter((item) => matchesStatus(item, query.status))
    .filter((item) => words.every((word) => `${item.name} ${item.project ?? ""}`.toLowerCase().includes(word)))
    .sort((a, b) => compare[query.sort](a, b) || b.createdAt - a.createdAt);
}

export function readQuery(params: URLSearchParams): Query {
  const pick = <T extends string>(value: string | null, allowed: Record<T, unknown>, fallback: T) =>
    value !== null && Object.hasOwn(allowed, value) ? (value as T) : fallback;
  return {
    project: params.get("project") ?? "",
    search: params.get("q") ?? "",
    status: pick(params.get("status"), STATUSES, "all"),
    sort: pick(params.get("sort"), SORTS, "newest"),
    view: params.get("view") === "list" ? "list" : "grid",
  };
}

/** Only what differs from the defaults goes in the address, so links stay short. */
export function writeQuery(query: Query) {
  const params = new URLSearchParams();
  if (query.project) params.set("project", query.project);
  if (query.search) params.set("q", query.search);
  if (query.status !== "all") params.set("status", query.status);
  if (query.sort !== "newest") params.set("sort", query.sort);
  if (query.view !== "grid") params.set("view", query.view);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const projectLink = (project: string | null) => `/${writeQuery({ ...DEFAULT_QUERY, project: project ?? UNSORTED })}`;
