import { apiRoute } from "@/lib/apiRoute";
import { submit } from "@/lib/agent";

export const POST = apiRoute(async ({ req, user }) => {
  const body = await req.json().catch(() => ({}));
  return submit(user, String(body.versionId ?? body.version_id ?? ""));
});
