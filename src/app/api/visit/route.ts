import { NextResponse } from "next/server";
import { q1 } from "@/lib/db";
import { recordTrail } from "@/lib/rooms";

export async function POST(req: Request) {
  const { from, to } = await req.json().catch(() => ({}));
  if (typeof from !== "string" || typeof to !== "string") return NextResponse.json({ error: "Send from and to room ids." }, { status: 400 });
  const ok = await q1("SELECT 1 FROM rooms WHERE id IN (?, ?) AND gx IS NOT NULL HAVING COUNT(*) = 2", [from, to]);
  if (ok) await recordTrail(from, to);
  return NextResponse.json({ ok: true });
}
