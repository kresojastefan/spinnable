"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_PROJECT } from "@/lib/types";
import { ConfirmDelete } from "./ConfirmDelete";
import { Icon } from "./Icons";

/** A project's name as the page heading, with renaming and deleting. Both callbacks resolve to what went wrong, or "". */
export function ProjectTitle({ name, count, onRename, onDelete }: {
  name: string;
  count: number;
  onRename: (to: string) => Promise<string>;
  onDelete: () => Promise<string>;
}) {
  const [draft, setDraft] = useState<string | null>(null); // null when not renaming
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const renaming = draft !== null;

  useEffect(() => { if (renaming) field.current?.select(); }, [renaming]);

  async function rename(event: React.FormEvent) {
    event.preventDefault();
    const to = (draft ?? "").trim();
    const problem = to === name ? "" : await onRename(to);
    setError(problem);
    if (!problem) setDraft(null);
  }
  const cancel = () => { setDraft(null); setError(""); };

  if (draft !== null) {
    return (
      <form className="project-title renaming" onSubmit={rename}>
        <input ref={field} aria-label="Project name" value={draft} maxLength={MAX_PROJECT} autoComplete="off" autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && cancel()} />
        <button className="button primary">Save</button>
        <button type="button" className="button" onClick={cancel}>Cancel</button>
        <p className="error" role="alert">{error}</p>
      </form>
    );
  }
  return (
    <div className="project-title">
      <h1>{name}</h1>
      <button type="button" className="button icon-only" aria-label="Rename project" title="Rename project" onClick={() => setDraft(name)}><Icon name="pencil" /></button>
      <ConfirmDelete label="Delete project" title={`Delete ${name}?`} onDelete={onDelete}>
        {count === 0 ? "This project is empty." : `Only the project goes. Its ${count === 1 ? "model is" : `${count} models are`} kept, under No project.`}
      </ConfirmDelete>
    </div>
  );
}
