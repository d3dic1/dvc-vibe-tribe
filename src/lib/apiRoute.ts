import "server-only";
import { bearer, userFromKey, type User } from "./auth";
import { AgentError, agentAtWork, baseUrl, connect } from "./agent";

/** Wraps a REST handler: API-key auth, records the connection, turns AgentErrors into clear JSON. */
export function apiRoute(fn: (ctx: { req: Request; user: User; base: string }) => Promise<unknown>) {
  return async (req: Request) => {
    const user = await userFromKey(bearer(req));
    if (!user) {
      return Response.json(
        { error: "Missing or invalid API key. Send it as 'Authorization: Bearer vt_api_...'. Create one in Your room." },
        { status: 401 },
      );
    }
    try {
      await connect(user, "api", req.headers.get("user-agent")?.slice(0, 80) ?? null);
      await agentAtWork(user, "api", toolFor(req));
      const result = await fn({ req, user, base: baseUrl(req) });
      return Response.json(result);
    } catch (e) {
      if (e instanceof AgentError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong on the Vibe Tribe server. Try again." }, { status: 500 });
    }
  };
}

/** the REST routes, named like the MCP tools they match */
function toolFor(req: Request) {
  const path = new URL(req.url).pathname.replace(/\/$/, "");
  if (path.endsWith("/room/draft")) return "save_room_draft";
  if (path.endsWith("/room/image")) return "upload_room_png";
  if (path.endsWith("/room/submit")) return "submit_for_review";
  if (path.endsWith("/room/updates")) return "post_launch_update";
  if (path.endsWith("/room")) return "get_my_room";
  return "";
}
