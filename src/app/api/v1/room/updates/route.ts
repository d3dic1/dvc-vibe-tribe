import { apiRoute } from "@/lib/apiRoute";
import { launchUpdate } from "@/lib/agent";

export const POST = apiRoute(async ({ req, user }) => {
  const body = await req.json().catch(() => ({}));
  return launchUpdate(user, body.text, body.url, body.at);
});
