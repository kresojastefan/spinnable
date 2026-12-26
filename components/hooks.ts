"use client";

import { useCallback, useEffect, useState } from "react";
import { isPending } from "@/lib/figures";
import type { ItemView } from "@/lib/types";

const POLL_MS = 4000;

/** The current time, every second. Null until the browser takes over from the server. */
export function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Every model, kept up to date while any are being made. */
export function useItems(initialItems: ItemView[]) {
  const [items, setItems] = useState(initialItems);
  const pending = items.filter(isPending).length;

  useEffect(() => setItems(initialItems), [initialItems]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch("/api/models");
        if (!stopped && response.ok) setItems(await response.json());
      } catch {
        // The next check tries again
      }
      if (!stopped && pending) timer = setTimeout(check, POLL_MS);
    };
    // The first check also catches up after the Back button, which shows an older copy of the page.
    timer = setTimeout(check, pending ? POLL_MS : 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pending]);

  /** Puts changed models in place right away, without waiting for the next check. */
  const merge = useCallback((changed: ItemView[]) => {
    const byId = new Map(changed.map((item) => [item.id, item]));
    setItems((now) => now.map((item) => byId.get(item.id) ?? item));
  }, []);

  const remove = useCallback((ids: string[]) => setItems((now) => now.filter((item) => !ids.includes(item.id))), []);

  return { items, pending, merge, remove };
}
