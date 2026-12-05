import { NextResponse } from "next/server";
import { listOpenQuests } from "@/lib/quests";

/** every open ask on the map, for the parcels waiting on islands */
export async function GET() {
  return NextResponse.json({ quests: await listOpenQuests() });
}
