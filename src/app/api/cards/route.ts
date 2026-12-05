import { NextResponse } from "next/server";
import { CardError, collectCard, myCards } from "@/lib/cards";

/** GET ?visitor= lists a visitor's cards with their facts; POST { roomId, visitor, name, variant } collects one */
export async function GET(req: Request) {
  const visitor = new URL(req.url).searchParams.get("visitor") ?? "";
  return NextResponse.json({ cards: await myCards(visitor) });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json({ card: await collectCard(body) });
  } catch (e) {
    if (e instanceof CardError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
