import { NextResponse } from "next/server";
import { q1 } from "@/lib/db";
import { recordTrail } from "@/lib/rooms";
import { recordVisit } from "@/lib/social";

export async function POST(req: Request) {
  const { from, to, visitor } = await req.json().catch(() => ({}));
  // every island visit counts towards island of the week, one per visitor a day
  if (typeof to === "string" && typeof visitor === "string" && (await q1("SELECT 1 FROM rooms WHERE id = ? AND gx IS NOT NULL", [to]))) await recordVisit(to, visitor);
  if (typeof from !== "string" || typeof to !== "string") return NextResponse.json({ ok: true });
  const ok = await q1("SELECT 1 FROM rooms WHERE id IN (?, ?) AND gx IS NOT NULL HAVING COUNT(*) = 2", [from, to]);
  if (ok) await recordTrail(from, to);
  return NextResponse.json({ ok: true });
}
