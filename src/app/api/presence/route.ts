import { NextResponse } from "next/server";
import { q1, run, now } from "@/lib/db";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const visitor = typeof body.visitor === "string" ? body.visitor.slice(0, 64) : null;
  if (visitor) {
    await run(
      "INSERT INTO presence (visitor_id, room_id, last_seen) VALUES (?, ?, ?) ON CONFLICT(visitor_id) DO UPDATE SET room_id = excluded.room_id, last_seen = excluded.last_seen",
      [visitor, typeof body.room === "string" ? body.room : null, now()],
    );
  }
  const since = new Date(Date.now() - 60_000).toISOString();
  const r = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM presence WHERE last_seen > ?", [since]);
  return NextResponse.json({ online: Number(r?.n ?? 0) });
}
