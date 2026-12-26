import type { RunStats } from "./types";

const JSON_CHUNK = 0x4e4f534a;

export const isGlb = (file: Buffer) =>
  file.length > 20 &&
  file.toString("latin1", 0, 4) === "glTF" &&
  file.readUInt32LE(8) === file.length &&
  file.readUInt32LE(16) === JSON_CHUNK;

/** Reads the run details that gpu/glb_meta.py put inside the file. */
export function readStats(file: Buffer): RunStats | null {
  const scene = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
  const stats = scene.asset?.extras?.spinnable;
  return stats?.version === 1 ? stats : null;
}
