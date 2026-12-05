import "server-only";
import { currentUser, type User } from "./auth";
import { AgentError } from "./agent";

/** Wraps a handler that needs a signed-in member (the browser session, not an agent key). */
export function sessionRoute(fn: (ctx: { req: Request; user: User }) => Promise<unknown>, opts: { admin?: boolean } = {}) {
  return async (req: Request) => {
    const user = await currentUser();
    if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
    if (opts.admin && user.role !== "admin") return Response.json({ error: "Only admins can do that." }, { status: 403 });
    try {
      return Response.json(await fn({ req, user }));
    } catch (e) {
      if (e instanceof AgentError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
    }
  };
}
