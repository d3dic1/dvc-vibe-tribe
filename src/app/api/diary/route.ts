import { NextResponse } from "next/server";
import { diaryFor } from "@/lib/alive";

/** GET ?room= an island's diary: every approved change and launch, oldest first */
export async function GET(req: Request) {
  return NextResponse.json({ entries: await diaryFor(new URL(req.url).searchParams.get("room") ?? "") });
}
