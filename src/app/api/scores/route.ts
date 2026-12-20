import { connection } from "next/server";
import { deps, getBoards, submitScore } from "@/server/scores";

// The shared top-ten boards: GET reads both, POST adds a finished or ended climb.

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  await connection(); // always read the boards fresh, never at build time
  const d = deps();
  if (!d) return json(503, { offline: true });
  try {
    const r = await getBoards(d);
    return json(r.status, r.body);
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
