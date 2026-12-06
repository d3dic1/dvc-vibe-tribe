import { pollFor, respond, votePoll } from "@/lib/social";

/** GET ?room=&visitor= an island's poll; POST { visitor, pollId, choice } votes (you can change it) */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  return respond(async () => ({ poll: await pollFor(u.get("room") ?? "", u.get("visitor") ?? undefined) }));
}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(() => votePoll(b));
}
