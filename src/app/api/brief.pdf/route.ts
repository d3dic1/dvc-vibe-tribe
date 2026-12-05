import { bearer, connectionsFor, currentUser, userFromKey } from "@/lib/auth";
import { baseUrl } from "@/lib/agent";
import { roomForOwner } from "@/lib/rooms";
import { buildBriefPdf } from "@/lib/pdf";

export const dynamic = "force-dynamic";

/** The art sheet: unlocked once the member has a real MCP or API-key connection. */
export async function GET(req: Request) {
  const user = (await currentUser()) ?? (await userFromKey(bearer(req)));
  if (!user) return Response.json({ error: "Sign in, or send your API key, to download your room brief." }, { status: 401 });
  const conns = await connectionsFor(user.id);
  if (conns.length === 0)
    return Response.json({ error: "Connect an agent with MCP or an API key first. The brief unlocks after the first connection." }, { status: 403 });
  const room = await roomForOwner(user.id);
  const bytes = await buildBriefPdf({ username: user.username, base: baseUrl(req), roomSlug: room?.slug });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="vibe-tribe-room-brief-${user.username}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
