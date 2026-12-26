import type { RunStats } from "./types";

/** Typical figures so the breakdown can be seen before a GPU is connected. Always labelled as examples. */
export const SAMPLE_STATS: RunStats = {
  version: 1,
  startedAt: 0,
  totalSeconds: 60,
  steps: { cutout: 0.1, look: 0.6, rough: 2.5, shape: 6.9, paint: 1.3, decode: 0.2, finish: 48 },
  loadSeconds: 30,
  gpu: { name: "NVIDIA L40S", memoryGb: 48, peakGb: 24, pricePerHour: 2.15 },
  model: { id: "microsoft/TRELLIS.2-4B", resolution: 1024, samplingSteps: 12, seed: 42 },
  mesh: { voxels: 1_500_000, rawTriangles: 4_000_000, triangles: 200_000, vertices: 120_000, textureSize: 2048 },
  photo: { width: 1600, height: 1200 },
};
