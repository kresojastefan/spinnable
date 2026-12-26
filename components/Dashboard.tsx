"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDollars, runCost } from "@/lib/figures";
import { projectsOf, readQuery, UNSORTED, writeQuery, type Query } from "@/lib/library";
import type { ItemView } from "@/lib/types";
import { CoverMaker } from "./CoverMaker";
import { useItems } from "./hooks";
import { Mark } from "./Icons";
import { Library } from "./Library";
import { NewModel } from "./NewModel";
import { ProjectNav } from "./ProjectNav";
import { deleteModel, moveModel, sendJson } from "./requests";

type Notice = { text: string; undo?: ItemView[] };

const NOTICE_MS = 8000;

/** The home page: projects on the left, the chosen project's models on the right. */
export function Dashboard({ initialItems, initialProjects, initialPastCost }: {
  initialItems: ItemView[];
  initialProjects: string[];
  /** Spent on models that have been deleted. */
  initialPastCost: number;
}) {
  const { items, merge, remove } = useItems(initialItems);
  const [saved, setSaved] = useState(initialProjects);
  const [pastCost, setPastCost] = useState(initialPastCost);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [dragged, setDragged] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const params = useSearchParams();
  const query = useMemo(() => readQuery(new URLSearchParams(params)), [params]);
  // The address holds the search and filters, so a view can be bookmarked and Back returns to it.
  const setQuery = useCallback((change: Partial<Query>) => {
    const next = writeQuery({ ...readQuery(new URLSearchParams(window.location.search)), ...change });
    window.history.replaceState(null, "", `${window.location.pathname}${next}`);
  }, []);

  useEffect(() => setSaved(initialProjects), [initialProjects]);
  useEffect(() => setPastCost(initialPastCost), [initialPastCost]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const projects = useMemo(() => projectsOf(items, saved), [items, saved]);
  const names = useMemo(() => projects.map((project) => project.name), [projects]);
  const onCover = useCallback((item: ItemView) => merge([item]), [merge]);
  const cost = items.reduce((sum, item) => sum + runCost(item), pastCost);

  /** Moves models one by one, so whatever did move is kept if one fails. */
  async function move(ids: Iterable<string>, project: string | null) {
    const before = items.filter((item) => new Set(ids).has(item.id) && item.project !== project);
    if (!before.length) return;
    const moved: ItemView[] = [];
    let problem = "";
    try {
      for (const { id } of before) moved.push(await moveModel(id, project));
    } catch (caught) {
      problem = (caught as Error).message;
    }
    merge(moved);
    if (!problem) setSelected(null);
    const what = moved.length === 1 ? moved[0].name : `${moved.length} models`;
    const text = !moved.length ? "" : project ? `Moved ${what} to ${moved[0].project}.` : `Took ${what} out of ${before.length === 1 ? before[0].project : "their projects"}.`;
    setNotice({ text: `${text} ${problem}`.trim(), undo: before.slice(0, moved.length) });
  }

  async function undo(before: ItemView[]) {
    setNotice(null);
    try {
      for (const { id, project } of before) merge([await moveModel(id, project)]);
    } catch (caught) {
      setNotice({ text: (caught as Error).message });
    }
  }

  /** Deletes the ticked models. The ones that can't be deleted stay ticked. */
  async function deleteSelected() {
    const gone: string[] = [];
    let problem = "";
    for (const id of selected ?? []) {
      try {
        setPastCost((await deleteModel(id)).pastCost);
        gone.push(id);
      } catch (caught) {
        problem = (caught as Error).message;
      }
    }
    remove(gone);
    setSelected(problem ? new Set([...(selected ?? [])].filter((id) => !gone.includes(id))) : null);
    if (!problem) setNotice({ text: `Deleted ${gone.length === 1 ? "1 model" : `${gone.length} models`}.` });
    return problem;
  }

  /** Makes, renames or deletes a project, then opens `next`. Resolves to what went wrong, or "". */
  async function changeProject(method: "POST" | "PATCH" | "DELETE", body: { name: string; to?: string }, next: (projects: string[]) => string) {
    try {
      const library = await sendJson<{ projects: string[]; items: ItemView[] }>(method, "/api/projects", body);
      setSaved(library.projects);
      merge(library.items);
      setQuery({ project: next(library.projects), search: "", status: "all" });
      return "";
    } catch (caught) {
      return (caught as Error).message;
    }
  }
  const tidy = (name: string) => name.replace(/\s+/g, " ").trim();

  return (
    <div className="app">
      <aside className="sidebar">
        <Link className="wordmark" href="/"><Mark />Spinnable</Link>
        <ProjectNav
          total={items.length}
          unsorted={items.filter((item) => item.project === null).length}
          projects={projects}
          current={query.project}
          dragging={dragged !== null}
          onPick={(project) => setQuery({ project })}
          onDrop={(project) => move(dragged ?? [], project)}
          onCreate={(name) => changeProject("POST", { name }, () => tidy(name))}
        />
        <p className="usage">GPU cost: about {formatDollars(cost)}</p>
      </aside>
      <Library
        items={items}
        query={query}
        projects={names}
        selected={selected}
        onSelect={setSelected}
        onQuery={setQuery}
        onMove={move}
        onDeleteSelected={deleteSelected}
        onDrag={setDragged}
        onNew={() => setAdding(true)}
        onRename={(to) => changeProject("PATCH", { name: query.project, to }, () => tidy(to))}
        onDelete={() => changeProject("DELETE", { name: query.project }, () => "")}
      />
      <CoverMaker items={items} onMade={onCover} />
      <NewModel open={adding} onOpen={() => setAdding(true)} onClose={() => setAdding(false)} project={names.includes(query.project) ? query.project : ""} projects={names} />
      <div className="toast" role="status">
        {notice && <p>{notice.text}{notice.undo?.length ? <button type="button" onClick={() => undo(notice.undo!)}>Undo</button> : null}</p>}
      </div>
    </div>
  );
}
