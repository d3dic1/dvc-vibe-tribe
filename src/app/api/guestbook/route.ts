import { NextResponse } from "next/server";
import { q, q1, run, now, uid, logEvent } from "@/lib/db";

export async function GET(req: Request) {
  const room = new URL(req.url).searchParams.get("room");
  const entries = await q("SELECT id, name, text, created_at FROM guestbook WHERE room_id = ? ORDER BY created_at DESC LIMIT 40", [room]);
  return NextResponse.json({ entries });
}

export async function POST(req: Request) {
  const { roomId, name, text, x, z, visitor } = await req.json().catch(() => ({}));
  const n = String(name ?? "").trim().slice(0, 40);
  const t = String(text ?? "").trim().slice(0, 200);
  if (!n || !t) return NextResponse.json({ error: "Add your name and a short note." }, { status: 400 });
  if (!(await q1("SELECT 1 FROM rooms WHERE id = ? AND gx IS NOT NULL", [roomId]))) return NextResponse.json({ error: "That room is not on the map." }, { status: 404 });
  const entry = { id: uid("gb_"), name: n, text: t, created_at: now() };
  await run("INSERT INTO guestbook (id, room_id, name, text, created_at) VALUES (?, ?, ?, ?, ?)", [entry.id, roomId, n, t, entry.created_at]);
  // everyone on the map sees a paper plane fly to the island
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-500, Math.min(500, v)) : null);
  await logEvent("note", roomId, typeof visitor === "string" ? visitor.slice(0, 8) : null, { name: n, x: num(x), z: num(z) });
  return NextResponse.json({ entry });
}
