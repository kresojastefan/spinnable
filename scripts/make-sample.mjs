// Builds public/sample.glb, a wind-up robot that stands in for real results.
import { writeFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// GLTFExporter expects the browser's FileReader.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

const paint = (color, metalness = 0.1, roughness = 0.35) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const teal = paint("#1fa39a");
const cream = paint("#f6ead0");
const orange = paint("#f2762e");
const steel = paint("#c9ced3", 0.9, 0.3);
const ink = paint("#1d2433", 0.2, 0.25);
const glow = new THREE.MeshStandardMaterial({ color: "#ffe27a", emissive: "#ffc933", emissiveIntensity: 0.6 });

const robot = new THREE.Group();
const add = (geometry, material, [x, y, z], [rx, ry, rz] = [0, 0, 0]) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  robot.add(mesh);
};
const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 5, r);
const rod = (r, h, r2 = r) => new THREE.CylinderGeometry(r2, r, h, 40);
const quarter = Math.PI / 2;

add(box(1.1, 1.15, 0.8, 0.14), teal, [0, 1.25, 0]);
add(box(0.74, 0.56, 0.08, 0.04), cream, [0, 1.34, 0.4]);
for (const [i, m] of [orange, glow, teal].entries()) add(rod(0.075, 0.06), m, [-0.22 + i * 0.22, 1.46, 0.45], [quarter, 0, 0]);
add(box(0.5, 0.07, 0.04, 0.015), ink, [0, 1.22, 0.45]);
add(rod(0.16, 0.16), steel, [0, 1.9, 0]);
add(box(0.92, 0.68, 0.72, 0.16), cream, [0, 2.28, 0]);
for (const side of [-1, 1]) {
  add(rod(0.15, 0.1), ink, [side * 0.21, 2.34, 0.36], [quarter, 0, 0]);
  add(new THREE.SphereGeometry(0.105, 32, 20), glow, [side * 0.21, 2.34, 0.39]);
  add(rod(0.13, 0.1), orange, [side * 0.5, 2.28, 0], [0, 0, quarter]);
  add(new THREE.SphereGeometry(0.17, 32, 20), steel, [side * 0.62, 1.62, 0]);
  add(rod(0.095, 0.62), teal, [side * 0.71, 1.28, 0.04], [-0.12, 0, side * 0.14]);
  add(new THREE.TorusGeometry(0.13, 0.055, 16, 32, Math.PI * 1.5), orange, [side * 0.76, 0.86, 0.1], [0, 0, -quarter / 2 - quarter * 2]);
  add(rod(0.13, 0.46), steel, [side * 0.28, 0.48, 0]);
  add(box(0.42, 0.26, 0.66, 0.1), orange, [side * 0.28, 0.13, 0.08]);
}
add(box(0.34, 0.06, 0.04, 0.015), ink, [0, 2.08, 0.36]);
add(rod(0.025, 0.34), steel, [0, 2.78, 0]);
add(new THREE.SphereGeometry(0.085, 32, 20), orange, [0, 2.98, 0]);
// Wind-up key
add(rod(0.05, 0.3), steel, [0, 1.3, -0.52], [quarter, 0, 0]);
for (const side of [-1, 1]) add(new THREE.TorusGeometry(0.15, 0.045, 16, 36), steel, [side * 0.17, 1.3, -0.68]);

const glb = await new GLTFExporter().parseAsync(robot, { binary: true });
await writeFile(new URL("../public/sample.glb", import.meta.url), Buffer.from(glb));
console.log(`sample.glb: ${(glb.byteLength / 1024).toFixed(0)} KB`);
