import { meetups, respond, rsvp } from "@/lib/social";

/** GET ?room=&visitor= upcoming meetups; POST { visitor, name, meetupId, going } says you're coming */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  return respond(async () => ({ meetups: await meetups({ roomId: u.get("room") ?? undefined, visitor: u.get("visitor") ?? undefined }) }));
}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(() => rsvp(b));
}
