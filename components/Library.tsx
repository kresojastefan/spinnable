"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { isPending } from "@/lib/figures";
import { applyQuery, inScope, matchesStatus, SORTS, STATUSES, UNSORTED, type Query, type Sort, type StatusFilter } from "@/lib/library";
import type { ItemView } from "@/lib/types";
import { ConfirmDelete } from "./ConfirmDelete";
import { Icon } from "./Icons";
import { ModelGrid } from "./ModelGrid";
import { ProjectField } from "./ProjectField";
import { ProjectTitle } from "./ProjectTitle";

const PAGE = 60;

type Props = {
  items: ItemView[];
  query: Query;
  projects: string[];
  onQuery: (change: Partial<Query>) => void;
  /** The ticked models, or null when not selecting. */
  selected: Set<string> | null;
  onSelect: (next: Set<string> | null) => void;
  onMove: (ids: Set<string>, project: string | null) => Promise<void>;
  onDeleteSelected: () => Promise<string>;
  onDrag: (ids: string[] | null) => void;
  onRename: (to: string) => Promise<string>;
  onDelete: () => Promise<string>;
  onNew: () => void;
};

/** The chosen project's models, with search, filters, sorting and moving several at once. */
export function Library({ items, query, projects, selected, onSelect, onQuery, onMove, onDeleteSelected, onDrag, onNew, onRename, onDelete }: Props) {
  const shown = useMemo(() => applyQuery(items, query), [items, query]);
  const scope = useMemo(() => inScope(items, query), [items, query]);
  const pending = items.filter(isPending).length;
  const isProject = projects.includes(query.project);
  const title = query.project === "" ? "All models" : query.project === UNSORTED ? "No project" : query.project;
  const filtered = query.search !== "" || query.status !== "all";

  // Long lists are drawn a page at a time, as they're scrolled to.
  const listKey = `${query.project}|${query.search}|${query.status}|${query.sort}`;
  const [page, setPage] = useState({ key: listKey, count: PAGE });
  const count = page.key === listKey ? page.count : PAGE;
  const more = useRef<HTMLButtonElement>(null);
  const showMore = () => setPage({ key: listKey, count: count + PAGE });
  useEffect(() => {
    const button = more.current;
    if (!button) return;
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && showMore(), { rootMargin: "600px" });
    watcher.observe(button);
    return () => watcher.disconnect();
  });

  function toggle(id: string) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    onSelect(next);
  }

  const layout = (view: Query["view"], label: string) => (
    <button type="button" className="button icon-only" aria-label={label} aria-pressed={query.view === view} onClick={() => onQuery({ view })}><Icon name={view} /></button>
  );

  return (
    <main className="library">
      <header className="library-head">
        {isProject ? <ProjectTitle key={query.project} name={query.project} count={scope.length} onRename={onRename} onDelete={onDelete} /> : <h1>{title}</h1>}
        <p className="unseen" role="status">{pending ? `${pending} being made` : ""}</p>
        {items.length > 0 && (
          <input
            type="search"
            aria-label="Search models"
            placeholder="Search models"
            value={query.search}
            onChange={(event) => onQuery({ search: event.target.value })}
          />
        )}
        <button type="button" className="button primary" onClick={onNew}><Icon name="plus" />New model</button>
      </header>

      {items.length > 0 && !(isProject && scope.length === 0) && (selected ? (
        <MoveBar
          selected={selected}
          shown={shown}
          projects={projects}
          onSelect={onSelect}
          onMove={onMove}
          onDelete={onDeleteSelected}
        />
      ) : (
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Status">
            {(Object.keys(STATUSES) as StatusFilter[]).map((status) => (
              <button key={status} type="button" aria-pressed={query.status === status} onClick={() => onQuery({ status })}>
                {STATUSES[status]} <span className="count">{scope.filter((item) => matchesStatus(item, status)).length}</span>
              </button>
            ))}
          </div>
          <select aria-label="Sort" value={query.sort} onChange={(event) => onQuery({ sort: event.target.value as Sort })}>
            {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <div className="layouts" role="group" aria-label="Layout">{layout("grid", "Grid")}{layout("list", "List")}</div>
          <button type="button" className="button" onClick={() => onSelect(new Set())}>Select</button>
        </div>
      ))}

      {shown.length > 0 ? (
        <>
          <ModelGrid items={shown.slice(0, count)} view={query.view} showProject={query.project === "" && projects.length > 0} selected={selected ?? undefined} onToggle={selected ? toggle : undefined} onDrag={onDrag} />
          {shown.length > count && <button ref={more} type="button" className="button more" onClick={showMore}>Show more</button>}
        </>
      ) : items.length === 0 || (isProject && scope.length === 0) ? (
        <button type="button" className="drop" onClick={onNew}>
          <Icon name="photo" />
          <strong>{items.length === 0 ? "Make your first 3D model" : `${query.project} is empty`}</strong>
          <span>Drop a photo anywhere on this page, or click to choose one.{items.length > 0 && " You can also drag models here from All models."}</span>
        </button>
      ) : (
        <div className="empty">
          <p>{filtered ? "No models match." : query.project === UNSORTED ? "Every model is in a project." : "This project doesn't exist any more."}</p>
          <button type="button" className="button" onClick={() => onQuery(filtered ? { search: "", status: "all" } : { project: "" })}>{filtered ? "Clear search and filters" : "Show all models"}</button>
        </div>
      )}
    </main>
  );
}

/** Moves or deletes the ticked models. */
function MoveBar({ selected, shown, projects, onSelect, onMove, onDelete }: {
  selected: Set<string>;
  shown: ItemView[];
  projects: string[];
  onSelect: (next: Set<string> | null) => void;
  onMove: (ids: Set<string>, project: string | null) => Promise<void>;
  onDelete: () => Promise<string>;
}) {
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState(false);
  const allShown = shown.length > 0 && shown.every((item) => selected.has(item.id));

  async function move(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    await onMove(selected, project.trim() || null);
    setBusy(false);
  }

  return (
    <form className="movebar" onSubmit={move}>
      <strong>{selected.size} selected</strong>
      <button type="button" className="button" onClick={() => onSelect(new Set(allShown ? [] : shown.map((item) => item.id)))}>{allShown ? "Clear" : `Select all ${shown.length}`}</button>
      <div className="field inline">
        <ProjectField id="move-project" value={project} projects={projects} onChange={setProject} label="Move to" />
      </div>
      <button className="button primary" disabled={busy || selected.size === 0}>{busy ? "Moving…" : "Move"}</button>
      <ConfirmDelete label={`Delete ${selected.size === 1 ? "model" : `${selected.size} models`}`} title={selected.size === 1 ? "Delete this model?" : `Delete ${selected.size} models?`} disabled={busy || selected.size === 0} onDelete={onDelete}>
        The photos and 3D files are deleted for good.
      </ConfirmDelete>
      <button type="button" className="button" disabled={busy} onClick={() => onSelect(null)}>Cancel</button>
    </form>
  );
}
