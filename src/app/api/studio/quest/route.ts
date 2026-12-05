import { sessionRoute } from "@/lib/session";
import { AgentError } from "@/lib/agent";
import { closeQuest, myQuest, postQuest, QuestError } from "@/lib/quests";

/** an owner's ask to the tribe: GET it, POST { ask } to post or replace it, POST { close: true } to close it */
export const GET = sessionRoute(async ({ user }) => ({ quest: await myQuest(user.id) }));

export const POST = sessionRoute(async ({ req, user }) => {
  const body = await req.json().catch(() => ({}));
  try {
    if (body.close) await closeQuest(user.id);
    else await postQuest(user.id, String(body.ask ?? ""));
  } catch (e) {
    if (e instanceof QuestError) throw new AgentError(e.message);
    throw e;
  }
  return { quest: await myQuest(user.id) };
});
