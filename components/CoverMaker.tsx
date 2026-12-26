"use client";

import type { ModelViewerElement } from "@google/model-viewer";
import { createElement, useEffect, useRef, useState } from "react";
import type { ItemView } from "@/lib/types";
import { COVER_ORBIT } from "./camera";

const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

/** Photographs finished models for their tiles, one at a time and out of sight. */
export function CoverMaker({ items, onMade }: { items: ItemView[]; onMade: (item: ItemView) => void }) {
  const viewer = useRef<ModelViewerElement>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const next = items.find((item) => item.stage === "ready" && !item.cover && !skipped.includes(item.id))?.id;

  useEffect(() => {
    const element = viewer.current;
    if (!next || !element) return;
    let stopped = false;
    const skip = () => { if (!stopped) setSkipped((now) => [...now, next]); };

    async function photograph() {
      try {
        await frame();
        if (stopped) return;
        const cover = await element!.toBlob({ mimeType: "image/webp", qualityArgument: 0.9 });
        const response = await fetch(`/api/models/${next}/cover`, { method: "PUT", body: cover });
        if (!response.ok) return skip();
        const item = await response.json();
        if (!stopped) onMade(item);
      } catch {
        skip(); // the tile keeps showing the photo
      }
    }

    element.addEventListener("load", photograph);
    element.addEventListener("error", skip);
    import("@google/model-viewer").catch(skip);
    return () => {
      stopped = true;
      element.removeEventListener("load", photograph);
      element.removeEventListener("error", skip);
    };
  }, [next, onMade]);

  if (!next) return null;
  return (
    <div className="cover-maker" aria-hidden="true">
      {createElement("model-viewer", { key: next, ref: viewer, src: `/api/models/${next}/file`, "camera-orbit": COVER_ORBIT, loading: "eager", "interaction-prompt": "none", "shadow-intensity": "1", "shadow-softness": "0.8", tabIndex: -1 })}
    </div>
  );
}
