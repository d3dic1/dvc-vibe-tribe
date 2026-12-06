import { follow, respond } from "@/lib/social";

/** POST { visitor, roomId, on } follows an island (or stops, with on: false) */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(() => follow(b));
}
