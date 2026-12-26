"use client";

import { useState } from "react";
import { backdrop } from "@/lib/backdrop";
import { UNSORTED, type Project } from "@/lib/library";
import { MAX_PROJECT } from "@/lib/types";
import { Icon } from "./Icons";

type Props = {
  total: number;
  unsorted: number;
  projects: Project[];
  current: string;
  /** True while models are being dragged, when the projects become places to drop them. */
  dragging: boolean;
  onPick: (project: string) => void;
  onDrop: (project: string | null) => void;
  /** Resolves to what went wrong, or "" when the project was made. */
  onCreate: (name: string) => Promise<string>;
};

// Photos dropped from the computer are for the whole page, not for one project.
const isPhoto = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");

/** All models, then each project. Models can be dropped on a project to move them there. */
export function ProjectNav({ total, unsorted, projects, current, dragging, onPick, onDrop, onCreate }: Props) {
  const [over, setOver] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null); // null until "New project" is pressed
  const [error, setError] = useState("");

  async function create(event: React.FormEvent) {
    event.preventDefault();
    const problem = await onCreate(name ?? "");
    setError(problem);
    if (!problem) setName(null);
  }
  const cancel = () => { setName(null); setError(""); };

  const entry = (value: string, label: string, count: number, picture: React.ReactNode, target?: string | null) => {
    const droppable = target !== undefined;
    return (
      <li key={value || "all"}>
        <button
          type="button"
          className={dragging && droppable ? (over === value ? "target over" : "target") : undefined}
          aria-pressed={current === value}
          onClick={() => onPick(value)}
          onDragOver={droppable ? (event) => { if (isPhoto(event)) return; event.preventDefault(); setOver(value); } : undefined}
          onDragLeave={() => setOver(null)}
          onDrop={droppable ? (event) => { if (isPhoto(event)) return; event.preventDefault(); setOver(null); onDrop(target); } : undefined}
        >
          {picture}
          <span className="label">{label}</span>
          <span className="count">{count}</span>
        </button>
      </li>
    );
  };

  return (
    <nav className="projects" aria-label="Projects">
      <ul>
        {entry("", "All models", total, <span className="chip"><Icon name="grid" /></span>)}
        <li className="projects-head">
          <h2>Projects</h2>
          <button type="button" aria-label="New project" title="New project" onClick={() => setName("")}><Icon name="plus" /></button>
        </li>
        {name !== null && (
          <li>
            <form onSubmit={create}>
              <input aria-label="New project's name" placeholder="Name, then Enter" value={name} maxLength={MAX_PROJECT} autoComplete="off" autoFocus
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => event.key === "Escape" && cancel()}
                onBlur={() => !name.trim() && cancel()} />
              <p className="error" role="alert">{error}</p>
            </form>
          </li>
        )}
        {projects.map((project) => entry(
          project.name,
          project.name,
          project.count,
          project.cover ? <span className={`chip ${backdrop(project.cover)}`}><img src={`/api/models/${project.cover}/cover`} alt="" draggable={false} /></span> : <span className="chip"><Icon name="folder" /></span>,
          project.name,
        ))}
        {projects.length > 0 && (unsorted > 0 || dragging) && entry(UNSORTED, "No project", unsorted, <span className="chip" />, null)}
      </ul>
      {projects.length === 0 && name === null && <p className="hint">Group your models by making a project with the plus button.</p>}
    </nav>
  );
}
