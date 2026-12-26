"use client";

import type { ModelViewerElement } from "@google/model-viewer";
import Image from "next/image";
import { createElement, useEffect, useRef, useState } from "react";
import type { ItemView } from "@/lib/types";
import { COVER_ORBIT, SPIN_SPEED } from "./camera";

/** The model on its backdrop, spinning while `spin` is set. Until it has been photographed, the photo. */
export function Thumb({ item, size, spin }: { item: ItemView; size: number; spin: boolean }) {
  if (!item.cover) {
    return (
      <span className="thumb photo">
        <Image src={`/api/models/${item.id}/photo`} alt="" width={size} height={size} sizes={`${size}px`} draggable={false} />
        {item.stage === "building" && <span className="scan" aria-hidden="true" />}
      </span>
    );
  }
  return (
    <span className="thumb">
      <Spinning id={item.id} on={spin} />
    </span>
  );
}

/** The still picture, swapped for the real model once that has loaded. Both start from the same angle. */
function Spinning({ id, on }: { id: string; on: boolean }) {
  const viewer = useRef<ModelViewerElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const element = viewer.current;
    if (!on || !element) return;
    const show = () => setShown(true);
    element.addEventListener("load", show);
    import("@google/model-viewer").catch(() => {}); // the still picture stays
    return () => {
      element.removeEventListener("load", show);
      setShown(false);
    };
  }, [on]);

  return (
    <>
      <img className={shown ? "cover behind" : "cover"} src={`/api/models/${id}/cover`} alt="" loading="lazy" draggable={false} />
      {on && createElement("model-viewer", {
        ref: viewer,
        src: `/api/models/${id}/file`,
        class: shown ? "live" : "live behind",
        loading: "eager",
        "auto-rotate": "",
        "auto-rotate-delay": "0",
        "rotation-per-second": SPIN_SPEED,
        "camera-orbit": COVER_ORBIT,
        "shadow-intensity": "1",
        "shadow-softness": "0.8",
        "interaction-prompt": "none",
        "aria-hidden": "true",
        tabIndex: -1,
      })}
    </>
  );
}
