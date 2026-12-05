import { NextResponse } from "next/server";
import { TradeError, answerTrade, cancelTrade, offerTrade, tradesFor } from "@/lib/trades";

/**
 * GET ?visitor= lists offers waiting for you and your own open ones.
 * POST { action: "offer", visitor, name, to, give, want? } | { action: "accept" | "decline" | "cancel", visitor, id }
 */
export async function GET(req: Request) {
  return NextResponse.json(await tradesFor((new URL(req.url).searchParams.get("visitor") ?? "").slice(0, 64)));
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const visitor = String(b.visitor ?? "").slice(0, 64);
  const id = String(b.id ?? "");
  try {
    if (b.action === "offer") return NextResponse.json(await offerTrade(b));
    if (!visitor) throw new TradeError("Missing visitor.");
    if (b.action === "accept" || b.action === "decline") return NextResponse.json(await answerTrade(visitor, id, b.action === "accept"));
    if (b.action === "cancel") return NextResponse.json(await cancelTrade(visitor, id));
    throw new TradeError("Unknown action.");
  } catch (e) {
    if (e instanceof TradeError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
