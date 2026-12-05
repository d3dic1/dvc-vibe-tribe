import { sessionRoute } from "@/lib/session";
import { agreeBridge, myBridges } from "@/lib/alive";

export async function GET() {
  const { currentUser } = await import("@/lib/auth");
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json(await myBridges(user.id));
}

/** POST { other, yes } says yes (or no) to a bridge with another island */
export const POST = sessionRoute(async ({ req, user }) => {
  const { other, yes } = await req.json().catch(() => ({}));
  const r = await agreeBridge(user.id, String(other ?? ""), yes !== false);
  return { ...r, ...(await myBridges(user.id)) };
});
