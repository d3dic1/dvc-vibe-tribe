import "server-only";
import { bearer, userFromKey, type User } from "./auth";
import { AgentError, baseUrl, connect } from "./agent";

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
      const result = await fn({ req, user, base: baseUrl(req) });
      return Response.json(result);
    } catch (e) {
      if (e instanceof AgentError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong on the Vibe Tribe server. Try again." }, { status: 500 });
    }
  };
}
