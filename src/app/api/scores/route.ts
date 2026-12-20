import { connection } from "next/server";
import { deps, getBoards, submitScore } from "@/server/scores";

// The shared top-ten boards: GET reads both, POST adds a finished or ended climb.

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Vercel's CDN serves the boards for 5 seconds (then a little stale while it
 * refreshes), so most reads never reach this function or the database.
 * Vercel strips s-maxage before the header reaches the browser.
 */
const SHARED = "public, max-age=0, s-maxage=5, stale-while-revalidate=25";

export async function GET() {
  await connection(); // always read the boards fresh, never at build time
  const d = deps();
  if (!d) return json(503, { offline: true });
  try {
    const r = await getBoards(d);
    return Response.json(r.body, { status: r.status, headers: { "Cache-Control": SHARED } });
  } catch {
    return json(503, { offline: true });
  }
}

export async function POST(request: Request) {
  const d = deps();
  if (!d) return json(503, { offline: true });
  const input = await request.json().catch(() => null);
  const sender = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    const r = await submitScore(d, input, sender);
    return json(r.status, r.body);
  } catch {
    return json(503, { offline: true });
  }
}
