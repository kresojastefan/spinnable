"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { MAX_NAME, type ItemView } from "@/lib/types";
import { Icon } from "./Icons";
import { ProjectField } from "./ProjectField";

type Draft = { blob: Blob; url: string; name: string };

const MAX_BATCH = 10;
const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** Adds photos, names them and sends each off as its own run. Photos can be dropped anywhere on the page. */
export function NewModel({ open, onOpen, onClose, project: startProject, projects }: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  project: string;
  projects: string[];
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [project, setProject] = useState(startProject);
  const [busy, setBusy] = useState<"" | "opening" | "sending">("");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  // Follows the project picked on the dashboard until photos have been added.
  useEffect(() => { if (!drafts.length) setProject(startProject); }, [startProject, drafts.length]);

  async function add(list: FileList | null | undefined) {
    const files = [...(list ?? [])]; // copied now, because the picker is emptied straight after
    if (!files.length || busy) return;
    const room = MAX_BATCH - drafts.length;
    const problems = files.length > room ? [`You can send ${MAX_BATCH} photos at a time, so some were left out.`] : [];
    const added: Draft[] = [];
    setBusy("opening");
    setError("");
    for (const file of files.slice(0, room)) {
      try {
        const blob = await shrinkPhoto(file);
        added.push({ blob, url: URL.createObjectURL(blob), name: "" });
      } catch (problem) {
        problems.push(files.length > 1 ? `${file.name}: ${(problem as Error).message}` : (problem as Error).message);
      }
    }
    setDrafts([...drafts, ...added]);
    setError(problems.join(" "));
    setBusy("");
  }

  // Set again after every render, so a drop always sees the current photos.
  useEffect(() => {
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    };
    const leave = (event: DragEvent) => { if (!event.relatedTarget) setDragging(false); };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      onOpen();
      add(event.dataTransfer?.files);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  });

  function drop(gone: Draft[]) {
    for (const draft of gone) URL.revokeObjectURL(draft.url);
    setDrafts(drafts.filter((draft) => !gone.includes(draft)));
  }

  async function send(draft: Draft): Promise<ItemView> {
    const form = new FormData();
    form.set("photo", draft.blob, "photo");
    form.set("name", draft.name);
    form.set("project", project);
    const response = await fetch("/api/models", { method: "POST", body: form });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.error ?? "The upload didn't go through. Try again.");
    return result;
  }

  async function make(event: React.FormEvent) {
    event.preventDefault();
    setBusy("sending");
    setError("");
    const sent: ItemView[] = [];
    let problem = "";
    try {
      for (const draft of drafts) sent.push(await send(draft));
    } catch (caught) {
      problem = caught instanceof TypeError ? "Couldn't reach the site. Check that it's still running and try again." : (caught as Error).message;
    }
    // One photo opens its own page. Several show up together in the library.
    if (drafts.length === 1 && sent.length === 1) return router.push(`/t/${sent[0].id}`);
    drop(drafts.slice(0, sent.length)); // anything that wasn't sent stays, ready to try again
    if (sent.length) router.refresh();
    setError(problem);
    setBusy("");
    if (!problem) onClose();
  }

  const pick = () => picker.current?.click();
  const count = drafts.length;

  return (
    <>
      <dialog ref={dialog} className="dialog" aria-labelledby="new-title" onClose={onClose}>
        <header>
          <h2 id="new-title">New model</h2>
          <button type="button" className="button icon-only" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(event) => { add(event.target.files); event.target.value = ""; }} />

        {count === 0 ? (
          <button type="button" className="drop" disabled={busy !== ""} onClick={pick}>
            <Icon name="photo" />
            <strong>{busy ? "Opening…" : "Drop photos here, or click to choose"}</strong>
            <span>One object per photo, on a plain background, with all of it in frame.</span>
          </button>
        ) : (
          <form onSubmit={make}>
            <ul className="drafts">
              {drafts.map((draft, index) => (
                <li key={draft.url}>
                  <img src={draft.url} alt="" />
                  <input
                    aria-label={count === 1 ? "Name" : `Name of photo ${index + 1}`}
                    value={draft.name}
                    maxLength={MAX_NAME}
                    placeholder="Name (optional)"
                    autoComplete="off"
                    onChange={(event) => setDrafts(drafts.map((other) => (other === draft ? { ...draft, name: event.target.value } : other)))}
                  />
                  <button type="button" className="button icon-only" disabled={busy !== ""} aria-label={`Remove photo ${index + 1}`} onClick={() => drop([draft])}><Icon name="close" /></button>
                </li>
              ))}
            </ul>
            {count < MAX_BATCH && <button type="button" className="button" disabled={busy !== ""} onClick={pick}><Icon name="plus" />{busy === "opening" ? "Opening…" : "Add photos"}</button>}
            <div className="field"><ProjectField id="new-project" value={project} projects={projects} onChange={setProject} /></div>
            <footer>
              <p>{count === 1 ? "Uses 1 GPU run" : `Uses ${count} GPU runs`}</p>
              <button className="button primary" disabled={busy !== ""}>{busy === "sending" ? "Sending…" : count === 1 ? "Make 3D model" : `Make ${count} models`}</button>
            </footer>
          </form>
        )}
        <p className="error" role="alert">{error}</p>
      </dialog>
      {dragging && !open && <div className="drop-anywhere" aria-hidden="true">Drop photos to make 3D models</div>}
    </>
  );
}
