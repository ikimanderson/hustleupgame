import { deps, startRun } from "@/server/scores";

// Signs a ticket when a climb starts, and returns that climb's board so the
// game knows whether a run has made the top ten.

export async function POST(request: Request) {
  const d = deps();
  const headers = { "Cache-Control": "no-store" };
  if (!d) return Response.json({ offline: true }, { status: 503, headers });
  const input = await request.json().catch(() => null);
  try {
    const r = await startRun(d, input);
    return Response.json(r.body, { status: r.status, headers });
  } catch {
    return Response.json({ offline: true }, { status: 503, headers });
  }
}
