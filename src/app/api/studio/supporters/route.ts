import { sessionRoute } from "@/lib/session";
import { ownerSupporters, thank } from "@/lib/alive";

export async function GET() {
  const { currentUser } = await import("@/lib/auth");
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json(await ownerSupporters(user.id));
}

/** POST { id } sends a supporter a thank-you */
export const POST = sessionRoute(async ({ req, user }) => {
  const { id } = await req.json().catch(() => ({}));
  await thank(user.id, String(id ?? ""));
  return ownerSupporters(user.id);
});
