import { sessionRoute } from "@/lib/session";
import { launchUpdate } from "@/lib/agent";

export const POST = sessionRoute(async ({ req, user }) => {
  const { text, url } = await req.json().catch(() => ({}));
  return launchUpdate(user, text, url);
});
