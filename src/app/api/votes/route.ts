import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { q1, logEvent } from "@/lib/db";
import { castVote } from "@/lib/rooms";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in as a member to vote." }, { status: 401 });
  if (!user.is_member) return NextResponse.json({ error: "Become a member in Your room to vote." }, { status: 403 });
  const { roomId, value, visitor } = await req.json().catch(() => ({}));
  if (![-1, 0, 1].includes(value)) return NextResponse.json({ error: "A vote is 1, -1 or 0." }, { status: 400 });
  const room = await q1("SELECT 1 FROM rooms WHERE id = ? AND gx IS NOT NULL", [roomId]);
  if (!room) return NextResponse.json({ error: "That room is not on the map." }, { status: 404 });
  const net = await castVote(user.id, roomId, value);
  if (value === 1) await logEvent("vote", roomId, typeof visitor === "string" ? visitor.slice(0, 8) : null, { net });
  return NextResponse.json({ net });
}
