import { apiRoute } from "@/lib/apiRoute";
import { AgentError, saveDraft } from "@/lib/agent";

/** POST { spec?, profile? } -> a private draft */
export const POST = apiRoute(async ({ req, user, base }) => {
  const body = await req.json().catch(() => {
    throw new AgentError("Send a JSON body: { \"spec\": {...}, \"profile\": {...} }");
  });
  return saveDraft(user, "api", { spec: body.spec, profile: body.profile }, base);
});
