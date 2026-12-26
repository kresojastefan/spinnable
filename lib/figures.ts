import type { ItemView } from "./types";

/** Estimated GPU cost of one run, counting the time it took to load the model. */
export function runCost(item: ItemView) {
  const stats = item.result?.stats;
  if (item.sample || !stats?.gpu.pricePerHour) return 0;
  return (((stats.loadSeconds ?? 0) + stats.totalSeconds) / 3600) * stats.gpu.pricePerHour;
}

/** Seconds from upload to finished model, or null when that wasn't measured. */
export function runSeconds(item: ItemView) {
  const stats = item.result?.stats;
  return item.sample || !stats ? null : (stats.startedAt - item.createdAt) / 1000 + stats.totalSeconds;
}

export const isPending = (item: ItemView) => item.stage === "waking" || item.stage === "building";

export function formatSeconds(value: number) {
  if (value < 90) return `${value.toFixed(value < 10 ? 1 : 0)} s`;
  const [minutes, seconds] = [Math.floor(Math.round(value) / 60), Math.round(value) % 60];
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

export const formatDollars = (value: number) => (value > 0 && value < 0.01 ? "under $0.01" : `$${value.toFixed(2)}`);

export const formatClock = (from: number, now: number) => {
  const seconds = Math.max(0, Math.floor((now - from) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
