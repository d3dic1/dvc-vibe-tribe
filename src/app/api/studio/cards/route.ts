import { sessionRoute } from "@/lib/session";
import { AgentError } from "@/lib/agent";
import { CardError, collectorsFor, signCards } from "@/lib/cards";

/** the owner's collectors: GET lists who collected their card; POST { ids | all, note } signs them */
export const GET = sessionRoute(async ({ user }) => collectorsFor(user.id));

export const POST = sessionRoute(async ({ req, user }) => {
  const body = await req.json().catch(() => ({}));
  try {
    const ids = body.all ? "all" : Array.isArray(body.ids) ? body.ids.map(Number) : [];
    const r = await signCards(user.id, ids, typeof body.note === "string" ? body.note : null);
    return { ...r, ...(await collectorsFor(user.id)) };
  } catch (e) {
    if (e instanceof CardError) throw new AgentError(e.message);
    throw e;
  }
});
