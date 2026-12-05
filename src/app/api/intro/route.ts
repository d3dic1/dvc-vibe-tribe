import { currentUser } from "@/lib/auth";
import { introAudio } from "@/lib/alive";

/** GET ?room= plays an island's approved intro; GET ?id= plays one in review, for its owner and admins */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const id = u.searchParams.get("id");
  const a = await introAudio(id ? { id } : { roomId: u.searchParams.get("room") ?? "" });
  if (!a) return new Response("No intro.", { status: 404 });
  if (id && a.status !== "approved") {
    const user = await currentUser();
    if (!user || (user.id !== a.owner_id && user.role !== "admin")) return new Response("No intro.", { status: 404 });
  }
  return new Response(new Uint8Array(a.bytes), { headers: { "content-type": a.mime, "cache-control": id ? "no-store" : "public, max-age=300" } });
}
