import { NextResponse } from "next/server";
import { listPublicRooms } from "@/lib/rooms";

/** one island as the map draws it, for islands that rise or rebuild while a visitor is watching */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  const room = (await listPublicRooms()).find((r) => r.id === id);
  if (!room) return NextResponse.json({ error: "That island is not on the map." }, { status: 404 });
  return NextResponse.json({ room });
}
