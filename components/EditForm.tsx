"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_NAME, type ItemView } from "@/lib/types";
import { ProjectField } from "./ProjectField";
import { sendJson } from "./requests";

/** Renames a model or moves it to another project. */
export function EditForm({ item, projects, onSaved }: { item: ItemView; projects: string[]; onSaved: (item: ItemView) => void }) {
  const router = useRouter();
  const [name, setName] = useState(item.name);
  const [project, setProject] = useState(item.project ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = name.trim() !== item.name || project.trim() !== (item.project ?? "");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onSaved(await sendJson<ItemView>("PATCH", `/api/models/${item.id}`, { name, project }));
      router.refresh();
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }

  return (
    <form className="edit" onSubmit={save}>
      <div className="field">
        <label htmlFor="edit-name">Name</label>
        <input id="edit-name" value={name} maxLength={MAX_NAME} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="field"><ProjectField id="edit-project" value={project} projects={projects} onChange={setProject} /></div>
      {changed && <button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>}
      <p className="error" role="alert">{error}</p>
    </form>
  );
}
