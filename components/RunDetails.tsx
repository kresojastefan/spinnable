import { formatDollars, formatSeconds as seconds, runCost } from "@/lib/figures";
import type { ItemView, RunStats } from "@/lib/types";

const STEPS: { key: keyof RunStats["steps"]; name: string; what: string }[] = [
  { key: "cutout", name: "Cut out", what: "Removes the background so only your object is left." },
  { key: "look", name: "Look", what: "A vision model turns the photo into numbers that describe what it sees." },
  { key: "rough", name: "Rough shape", what: "Starts from random noise and works out which blocks of space the object fills, including the sides you can't see." },
  { key: "shape", name: "Fine shape", what: "Refines those blocks into detailed surfaces." },
  { key: "paint", name: "Paint", what: "Works out the colour, shine and metal of every part." },
  { key: "decode", name: "Unpack", what: "Expands the compressed result into a full 3D surface." },
  { key: "finish", name: "Finish", what: "Trims the surface to a web-friendly size and wraps the paint around it." },
];

const whole = new Intl.NumberFormat("en");
const short = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 });

/** Total time and cost. Opens to show where the time went and what came out. */
export function RunDetails({ item }: { item: ItemView }) {
  const stats = item.result?.stats;
  if (!item.result || !stats) return null;
  const { gpu, model, mesh, photo } = stats;
  const longest = Math.max(...Object.values(stats.steps));
  const wait = item.sample ? null : Math.max(0, (stats.startedAt - item.createdAt) / 1000);

  const facts: [string, string][] = [
    ["GPU", `${gpu.name}, ${gpu.memoryGb} GB`],
    ["Most memory used", `${gpu.peakGb} GB`],
    ...(gpu.pricePerHour ? [["GPU price", `$${gpu.pricePerHour} an hour`] as [string, string]] : []),
    ["AI model", model.id],
    ["Refining steps", `${model.samplingSteps} per stage`],
    ["Detail grid", `${model.resolution} × ${model.resolution} × ${model.resolution}`],
    ["Filled cells", short.format(mesh.voxels)],
    ["Triangles", `${short.format(mesh.rawTriangles)} made, ${short.format(mesh.triangles)} kept`],
    ["Corner points", whole.format(mesh.vertices)],
    ["Paint image", `${mesh.textureSize} × ${mesh.textureSize} pixels`],
    ["Photo used", `${photo.width} × ${photo.height} pixels`],
    ["3D file", `${(item.result.fileBytes / 1e6).toFixed(1)} MB`],
  ];

  const load = stats.loadSeconds ?? 0;
  const phases = wait === null ? null : [
    { key: "wait", name: "Waiting for a GPU", time: Math.max(0, wait - load) },
    { key: "load", name: "Loading the AI model", time: load },
    { key: "make", name: "Making the 3D model", time: stats.totalSeconds },
  ].filter(({ time }) => time > 0);

  return (
    <details className="run">
      <summary>{phases ? `${seconds(phases.reduce((sum, { time }) => sum + time, 0))}, about ${formatDollars(runCost(item))}` : "Example run"}</summary>
      {item.sample && <p className="example">These are example figures. Real ones appear once a GPU is connected.</p>}
      {phases && (
        <section aria-labelledby="run-title">
          <h2 id="run-title">Where the time went</h2>
          <div className="phases" aria-hidden="true">{phases.map(({ key, time }) => <span key={key} className={key} style={{ flexGrow: time }} />)}</div>
          <dl className="facts">
            {phases.map(({ key, name, time }) => <div key={key}><dt><span className={`key ${key}`} aria-hidden="true" />{name}</dt><dd>{seconds(time)}</dd></div>)}
          </dl>
        </section>
      )}
      <section aria-labelledby="steps-title">
        <h2 id="steps-title">Steps on the GPU</h2>
        <ol className="steps">
          {STEPS.map(({ key, name, what }) => {
            const time = stats.steps[key];
            return time === undefined ? null : (
              <li key={key}>
                <strong>{name}</strong>
                <span className="time">{seconds(time)}</span>
                <span className="bar" aria-hidden="true"><span style={{ width: `${Math.max(1, (time / longest) * 100)}%` }} /></span>
                <span className="what">{what}</span>
              </li>
            );
          })}
        </ol>
      </section>
      <section aria-labelledby="facts-title">
        <h2 id="facts-title">Technical details</h2>
        <dl className="facts">
          {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>
    </details>
  );
}
