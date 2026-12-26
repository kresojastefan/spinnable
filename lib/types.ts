export type Stage = "waking" | "building" | "ready" | "failed";

/** Measured on the GPU and stored inside each 3D file. Written by gpu/engine.py. */
export type RunStats = {
  version: 1;
  startedAt: number;
  totalSeconds: number;
  steps: Partial<Record<"cutout" | "look" | "rough" | "shape" | "paint" | "decode" | "finish", number>>;
  loadSeconds: number | null;
  gpu: { name: string; memoryGb: number; peakGb: number; pricePerHour: number | null };
  model: { id: string; resolution: number; samplingSteps: number; seed: number };
  mesh: { voxels: number; rawTriangles: number; triangles: number; vertices: number; textureSize: number };
  photo: { width: number; height: number };
};

export type Result = { stats: RunStats | null; fileBytes: number };

/** What the browser gets to see about an item. */
export type ItemView = {
  id: string;
  name: string;
  /** The folder it belongs to, or null when it has none. */
  project: string | null;
  createdAt: number;
  stage: Stage;
  sample: boolean;
  error: string | null;
  result: Result | null;
  /** Whether its tile has a picture of the finished model. */
  cover: boolean;
};


export const MAX_NAME = 32;
export const MAX_PROJECT = 40;

/** Tidies a typed project name. Empty means no project. */
export const cleanProject = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_PROJECT) || null;
export const MAX_PHOTO_BYTES = 4_000_000; // Vercel Functions reject bodies over 4.5 MB
