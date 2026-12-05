import { NextResponse } from "next/server";
import { TradeError, pinCard, tribeOf } from "@/lib/trades";

/** GET ?who=<short id> shows another visitor's tribe; POST { visitor, id, pin } pins or unpins one of your cards */
export async function GET(req: Request) {
  try {
    return NextResponse.json(await tribeOf(new URL(req.url).searchParams.get("who") ?? ""));
  } catch (e) {
    if (e instanceof TradeError) return NextResponse.json({ error: e.message }, { status: 404 });
    throw e;
  }
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await pinCard(String(b.visitor ?? "").slice(0, 64), Number(b.id), Boolean(b.pin)));
  } catch (e) {
    if (e instanceof TradeError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
