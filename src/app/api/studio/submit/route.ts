import { sessionRoute } from "@/lib/session";
import { submit } from "@/lib/agent";

export const POST = sessionRoute(async ({ req, user }) => {
  const { versionId } = await req.json().catch(() => ({}));
  return submit(user, String(versionId ?? ""));
});
