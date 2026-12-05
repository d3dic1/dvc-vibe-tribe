import { NextResponse } from "next/server";
import { deliverQuest, QuestError } from "@/lib/quests";

/** a visitor hands a carried ask to the island they are standing on */
export async function POST(req: Request) {
  const { questId, toRoomId, name, visitor } = await req.json().catch(() => ({}));
  try {
    const r = await deliverQuest(String(questId ?? ""), String(toRoomId ?? ""), String(name ?? ""), typeof visitor === "string" ? visitor.slice(0, 64) : null);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof QuestError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
