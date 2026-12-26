"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatClock, formatDollars, formatSeconds, isPending, runCost, runSeconds } from "@/lib/figures";
import { backdrop } from "@/lib/backdrop";
import type { View } from "@/lib/library";
import type { ItemView } from "@/lib/types";
import { useNow } from "./hooks";
import { Thumb } from "./Thumb";

const STATUS = { waking: "Waiting for a GPU", building: "Building", failed: "Didn't work", ready: "Ready" };

type Props = {
  items: ItemView[];
  openId?: string;
  view?: View;
  /** Shows the project on each model, for views that mix projects. */
  showProject?: boolean;
  /** When set, clicking a model ticks it instead of opening it. */
  selected?: Set<string>;
  onToggle?: (id: string) => void;
  /** When set, models can be dragged. Gets the dragged ones, then null when let go. */
  onDrag?: (ids: string[] | null) => void;
};

/** One tile, or one row in the list view, per model. */
export function ModelGrid({ items, openId, view = "grid", showProject = false, selected, onToggle, onDrag }: Props) {
  // Dates are only shown in the browser, which knows the person's time zone.
  const [dates, setDates] = useState<Intl.DateTimeFormat | null>(null);
  useEffect(() => setDates(new Intl.DateTimeFormat("en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })), []);
  // Pointing at a tile spins its model. The short wait skips tiles the pointer only passes over.
  const [spinning, setSpinning] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function point(id: string | null) {
    clearTimeout(timer.current);
    if (id === null) setSpinning(null);
    else if (view === "grid" && !matchMedia("(prefers-reduced-motion: reduce)").matches) timer.current = setTimeout(() => setSpinning(id), 80);
  }
  const size = view === "grid" ? 160 : 48;

  return (
    <ul className={view === "grid" ? "grid" : "rows"}>
      {items.map((item) => {
        const body = (
          <>
            <Thumb item={item} size={size} spin={spinning === item.id} />
            <strong className="name">{item.name}</strong>
            {showProject && <span className="project">{item.project ?? "No project"}</span>}
            {item.stage === "ready" ? <Took item={item} /> : <span className="status">{STATUS[item.stage]}{isPending(item) && <Elapsed since={item.createdAt} />}</span>}
            <span className="date">{dates?.format(item.createdAt) ?? "\u00a0"}</span>
          </>
        );
        const drag = onDrag && {
          draggable: true,
          onDragStart: (event: React.DragEvent) => {
            // A ticked model brings the other ticked ones along.
            const ids = selected?.has(item.id) ? [...selected] : [item.id];
            showDragged(event.dataTransfer, ids.length === 1 ? item.name : `${ids.length} models`);
            // After this event, because browsers can drop a drag when the page changes as it starts.
            setTimeout(() => { point(null); onDrag(ids); });
          },
          onDragEnd: () => onDrag(null),
        };
        const className = `tile ${item.stage} ${backdrop(item.id)}`;
        return (
          <li key={item.id} onPointerEnter={(event) => event.pointerType === "mouse" && point(item.id)} onPointerLeave={() => point(null)}>
            {onToggle ? (
              <label className={className} {...drag}>
                <input type="checkbox" className="tick" checked={selected?.has(item.id) ?? false} onChange={() => onToggle(item.id)} />
                {body}
              </label>
            ) : (
              <Link className={className} {...drag} href={`/t/${item.id}`} aria-current={item.id === openId ? "page" : undefined}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Puts a small label under the pointer in place of the browser's faded copy of the tile. */
function showDragged(transfer: DataTransfer, text: string) {
  const label = document.createElement("div");
  label.className = "dragged";
  label.textContent = text;
  document.body.append(label);
  transfer.effectAllowed = "move";
  transfer.setData("text/plain", text);
  transfer.setDragImage(label, -8, -8);
  setTimeout(() => label.remove()); // the browser has taken its picture by then
}

function Took({ item }: { item: ItemView }) {
  const seconds = runSeconds(item);
  const cost = runCost(item);
  return (
    <span className="took">
      <span>{seconds === null ? (item.sample ? "Sample model" : STATUS.ready) : formatSeconds(seconds)}</span>
      {cost > 0 && <span className="cost">{formatDollars(cost)}</span>}
    </span>
  );
}

function Elapsed({ since }: { since: number }) {
  const now = useNow();
  return <span className="clock" aria-hidden="true">{now === null ? "" : formatClock(since, now)}</span>;
}
