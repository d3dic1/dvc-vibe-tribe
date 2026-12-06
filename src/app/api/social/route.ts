import { following, friendsOf, ghostSteps, mailbox, respond, worldSocial } from "@/lib/social";

/** GET everything social the map draws: stalls, moods, polls, meetups, crews, island of the week; with ?visitor= also who you follow, your friends and unread mail */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const v = params.get("visitor") ?? "";
  // today's footprints, asked for on their own because there can be many
  if (params.get("ghosts")) return respond(async () => ({ steps: await ghostSteps() }));
  return respond(async () => {
    const world = await worldSocial();
    if (v.length < 16) return world;
    const [f, friends, mail] = await Promise.all([following(v), friendsOf(v).catch(() => []), mailbox(v).catch(() => [])]);
    return { ...world, following: f, friends, unread: mail.filter((m) => m.unread).length };
  });
}
