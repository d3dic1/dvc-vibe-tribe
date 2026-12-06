import { currentUser } from "@/lib/auth";
import {
  acceptInvite,
  cancelMeetup,
  closePoll,
  collaboratorsOf,
  createCrew,
  createInvite,
  featuredOrder,
  setFeaturedOrder,
  joinCrew,
  leaveCrew,
  myCrew,
  ownerExtras,
  postCrewNote,
  removeCollaborator,
  respond,
  scheduleMeetup,
  setMood,
  setStall,
  startPoll,
  SocialError,
} from "@/lib/social";

/** GET the owner's social side: followers, meetups, poll, stall, mood, collaborators and crew */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  return respond(async () => ({
    ...(await ownerExtras(user.id)),
    collaborators: await collaboratorsOf(user.id),
    crew: await myCrew(user.id),
    featured: (await featuredOrder(user.id)).titles,
  }));
}

/** POST { action, ... }: meetup, cancel-meetup, poll, close-poll, stall, mood, invite, accept-invite, remove-collaborator, crew-create, crew-join, crew-leave, crew-note */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const author = user.display_name || user.username;
  return respond(async () => {
    switch (b.action) {
      case "meetup":
        return scheduleMeetup(user.id, b);
      case "cancel-meetup":
        return cancelMeetup(user.id, String(b.id ?? ""));
      case "poll":
        return startPoll(user.id, b);
      case "close-poll":
        return closePoll(user.id);
      case "stall":
        return setStall(user.id, b.clear ? null : b);
      case "mood":
        return setMood(user.id, b.mood);
      case "invite":
        return createInvite(user.id);
      case "accept-invite":
        return acceptInvite(user.id, String(b.token ?? ""));
      case "remove-collaborator":
        return removeCollaborator(user.id, String(b.id ?? ""));
      case "crew-create":
        return createCrew(user.id, b.name);
      case "crew-join":
        return joinCrew(user.id, b.code);
      case "crew-leave":
        return leaveCrew(user.id);
      case "crew-note":
        return postCrewNote(user.id, b.text, author);
      case "featured-order":
        return setFeaturedOrder(user.id, b.titles);
      default:
        throw new SocialError("Unknown action.");
    }
  });
}
