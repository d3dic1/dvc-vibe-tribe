import { boost, respond } from "@/lib/social";

/** POST { visitor, updateId } boosts a launch: the more boosts, the taller its beam */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(() => boost(b));
}
