import type { NextRequest } from "next/server";

/**
 * There is no login, and every upload spends GPU credit. So other websites open in the
 * same browser must not be able to use this one: requests have to be addressed to this
 * computer, and changes have to come from the site's own pages.
 */
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function proxy(request: NextRequest) {
  // Browsers always send a host. Only Next.js itself doesn't, when it fetches a photo to shrink.
  const host = request.headers.get("host") ?? "localhost";
  const name = host.replace(/:\d+$/, "").toLowerCase();
  if (!LOCAL.has(name) && name !== process.env.SITE_HOST?.toLowerCase()) return refuse("Open this site at http://localhost:3217.");

  const origin = request.headers.get("origin");
  const own = origin ? origin.replace(/^https?:\/\//, "").toLowerCase() === host.toLowerCase() : request.headers.get("sec-fetch-site") !== "cross-site";
  if (!["GET", "HEAD"].includes(request.method) && !own) return refuse("Other websites can't make changes here.");
}

const refuse = (error: string) => Response.json({ error }, { status: 403 });

export const config = { matcher: "/((?!_next/static/).*)" };
