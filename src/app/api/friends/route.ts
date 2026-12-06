import { answerFriend, askFriend, friendsOf, respond, unfriend } from "@/lib/social";

/** GET ?visitor= your friends and requests; POST { action: "ask" | "answer" | "remove", ... } */
export async function GET(req: Request) {
  return respond(async () => ({ friends: await friendsOf(new URL(req.url).searchParams.get("visitor") ?? "") }));
}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(async () => {
    if (b.action === "answer") return answerFriend(b);
    if (b.action === "remove") return unfriend(String(b.visitor ?? ""), String(b.other ?? ""));
    return askFriend(b);
  });
}
