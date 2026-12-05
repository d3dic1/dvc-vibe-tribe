import { AliveError, claimStamp, give, wallet } from "@/lib/alive";

/**
 * GET ?visitor= your coins: balance, what earned them, and where you gave them.
 * POST { action: "stamp", visitor, roomId } claims the coins for a new passport stamp;
 * POST { action: "give", visitor, name, roomId | null, amount, note } gives coins to a room, or to the jar.
 */
export async function GET(req: Request) {
  return Response.json(await wallet(new URL(req.url).searchParams.get("visitor") ?? ""));
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === "stamp") return Response.json({ earned: await claimStamp(String(b.visitor ?? "").slice(0, 64), String(b.roomId ?? "")) });
    if (b.action === "give") return Response.json(await give(b));
    throw new AliveError("Unknown action.");
  } catch (e) {
    if (e instanceof AliveError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
