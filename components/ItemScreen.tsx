"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { backdrop } from "@/lib/backdrop";
import { formatClock } from "@/lib/figures";
import { projectLink } from "@/lib/library";
import type { ItemView } from "@/lib/types";
import { ConfirmDelete } from "./ConfirmDelete";
import { EditForm } from "./EditForm";
import { useItems, useNow } from "./hooks";
import { Icon } from "./Icons";
import { ModelGrid } from "./ModelGrid";
import { deleteModel } from "./requests";
import { RunDetails } from "./RunDetails";
import { Viewer } from "./Viewer";

const POLL_MS = 2000;
const MAX_NEIGHBOURS = 12;

/** One model: the viewer, or its progress, on the left and everything about it on the right. */
export function ItemScreen({ initialItem, initialItems, projects }: { initialItem: ItemView; initialItems: ItemView[]; projects: string[] }) {
  const router = useRouter();
  const [item, setItem] = useState(initialItem);
  const [error, setError] = useState("");
  const { items } = useItems(initialItems);
  const pending = item.stage === "waking" || item.stage === "building";

  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch(`/api/models/${item.id}`);
        if (stopped) return;
        if (response.ok) {
          setItem(await response.json());
          setError("");
        }
      } catch {
        if (!stopped) setError("Connection lost. Your model is still being made; checking again.");
      }
      if (!stopped) timer = setTimeout(check, POLL_MS);
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [item.id, pending]);

  const back = item.project ? projectLink(item.project) : "/";
  async function remove() {
    try {
      await deleteModel(item.id);
    } catch (problem) {
      return (problem as Error).message;
    }
    router.replace(back);
    router.refresh();
    return "";
  }

  const file = `/api/models/${item.id}/file`;
  const photo = `/api/models/${item.id}/photo`;
  const neighbours = items.filter((other) => other.project === item.project && other.id !== item.id);

  return (
    <div className="item">
      <header className="item-head">
        <Link className="button" href={back}><Icon name="back" />{item.project ?? "All models"}</Link>
        {!pending && (
          <div className="actions">
            <ConfirmDelete label="Delete model" title={`Delete ${item.name}?`} onDelete={remove}>The photo and 3D file are deleted for good.</ConfirmDelete>
            {item.stage === "ready" && <a className="button primary" href={file} download={`${item.name}.glb`}>Download GLB</a>}
          </div>
        )}
      </header>

      <main className="stage">
        <div className={`viewport ${backdrop(item.id)}`}>
          <h1 style={{ "--letters": Math.max(4, item.name.length) } as React.CSSProperties}>{item.name}</h1>
          {item.stage === "ready" ? (
            <>
              <Viewer src={file} name={item.name} />
              {item.sample && <p className="tag">Sample model</p>}
            </>
          ) : item.stage === "failed" ? (
            <div className="note" role="alert">
              <strong>This one didn't work</strong>
              <p>{item.error ?? "The photo didn't turn into a 3D model."}</p>
              <Link className="button" href="/">Try another photo</Link>
            </div>
          ) : (
            <>
              <img className="making" src={photo} alt={`Your photo of ${item.name}`} />
              <span className="scan" aria-hidden="true" />
              <Progress item={item} error={error} />
            </>
          )}
        </div>
        {neighbours.length > 0 && (
          <section className="neighbours" aria-labelledby="neighbours-title">
            <h2 id="neighbours-title">{item.project ? `More in ${item.project}` : "More models"}</h2>
            {neighbours.length > MAX_NEIGHBOURS && <Link href={projectLink(item.project)}>See all {neighbours.length + 1}</Link>}
            <ModelGrid items={neighbours.slice(0, MAX_NEIGHBOURS)} />
          </section>
        )}
      </main>

      <aside className="inspector" aria-label="About this model">
        <EditForm key={`${item.name}|${item.project}`} item={item} projects={projects} onSaved={setItem} />
        {!pending && (
          <section aria-labelledby="photo-title">
            <h2 id="photo-title">Photo</h2>
            <img className="source" src={photo} alt={`Your photo of ${item.name}`} />
          </section>
        )}
        {item.stage === "ready" && <RunDetails item={item} />}
      </aside>
    </div>
  );
}

function Progress({ item, error }: { item: ItemView; error: string }) {
  const now = useNow();
  const building = item.stage === "building";
  return (
    <div className="progress">
      <p role="status"><strong>{building ? "Building the 3D model" : "Waiting for a GPU"}</strong></p>
      <span className="clock">{now === null ? "" : formatClock(item.createdAt, now)}</span>
      <p>{building ? "This usually takes a minute or two, including loading the AI model." : "Up to three photos run at once. Any others wait their turn."} You can leave this page and come back.</p>
      <p className="error" role="alert">{error}</p>
    </div>
  );
}
