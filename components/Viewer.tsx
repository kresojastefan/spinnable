"use client";

import type { ModelViewerElement } from "@google/model-viewer";
import { createElement, useEffect, useRef, useState } from "react";
import { SPIN_SPEED } from "./camera";

export function Viewer({ src, name }: { src: string; name: string }) {
  const ref = useRef<ModelViewerElement>(null);
  const [spinning, setSpinning] = useState(false);
  const [state, setState] = useState<"loading" | "shown" | "error">("loading");

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onLoad = () => setState("shown");
    const onError = () => setState("error");
    element.addEventListener("load", onLoad);
    element.addEventListener("error", onError);
    setSpinning(!matchMedia("(prefers-reduced-motion: reduce)").matches);
    // Loaded here because it touches the DOM, and after the listeners so no event is missed.
    import("@google/model-viewer").catch(onError);
    return () => {
      element.removeEventListener("load", onLoad);
      element.removeEventListener("error", onError);
    };
  }, [src]);

  useEffect(() => { ref.current?.toggleAttribute("auto-rotate", spinning); }, [spinning]);

  return (
    <>
      {createElement("model-viewer", {
        ref,
        src,
        alt: `3D model of ${name}`,
        class: "viewer",
        "camera-controls": "",
        "touch-action": "pan-y",
        "auto-rotate-delay": "600",
        "rotation-per-second": SPIN_SPEED,
        "camera-orbit": "25deg 78deg 122%",
        "shadow-intensity": "1",
        "shadow-softness": "0.8",
        "interaction-prompt": "none",
        ar: "",
      })}
      {state === "shown" && <button type="button" className="button spin" onClick={() => setSpinning(!spinning)}>{spinning ? "Stop spinning" : "Spin"}</button>}
      {state === "loading" && <p className="note" role="status">Loading the 3D model…</p>}
      {state === "error" && <p className="note" role="alert">The 3D model couldn't load. Reload the page to try again.</p>}
    </>
  );
}
