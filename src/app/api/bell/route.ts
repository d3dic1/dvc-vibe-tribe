import { currentUser } from "@/lib/auth";
import { AliveError, ringBell, waveBack } from "@/lib/alive";

/** POST { action: "ring", roomId, visitor, name } rings an owner who is online; { action: "wave", to } is the owner waving back */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === "wave") {
      const user = await currentUser();
      if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
      return Response.json(await waveBack(user.id, String(b.to ?? "")));
    }
    return Response.json(await ringBell(b));
  } catch (e) {
    if (e instanceof AliveError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
