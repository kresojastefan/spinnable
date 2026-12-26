import "server-only";

/** Talks to the GPU deployment through Verda's job queue. */
const endpoint = () => process.env.VERDA_ENDPOINT_URL?.replace(/\/+$/, "");
const key = () => process.env.VERDA_INFERENCE_KEY;

export const gpuConnected = () => Boolean(endpoint() && key());

const headers = (id: string) => ({ Authorization: `Bearer ${key()}`, "X-Inference-Id": id });

/** Status and result live beside the deployment: https://host/status/<name> */
function queueUrl(kind: "status" | "result") {
  const url = new URL(endpoint()!);
  return `${url.origin}/${kind}${url.pathname}`;
}

export async function submit(id: string, photo: Buffer, type: string) {
  const response = await fetch(`${endpoint()}/generate`, {
    method: "POST",
    headers: { ...headers(id), Prefer: "respond-async", "Content-Type": type },
    body: new Uint8Array(photo),
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Verda answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

export type JobStatus = "Initialized" | "Queue" | "Inference" | "Completed" | "Error";

export async function getStatus(id: string): Promise<JobStatus> {
  const response = await fetch(queueUrl("status"), { headers: headers(id), cache: "no-store", signal: AbortSignal.timeout(15_000), redirect: "error" });
  if (!response.ok) throw new Error(`Verda status answered ${response.status}`);
  return (await response.json()).Status;
}

export const getResult = (id: string) =>
  fetch(queueUrl("result"), { headers: headers(id), cache: "no-store", signal: AbortSignal.timeout(120_000), redirect: "error" });
