import { q1 } from "@/lib/db";
import { currentUser } from "@/lib/auth";

/** Room PNGs. Approved versions are public; drafts are visible to their owner and admins only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await q1<{ image: ArrayBuffer | null; status: string; owner_id: string }>(
    "SELECT v.image, v.status, r.owner_id FROM room_versions v JOIN rooms r ON r.id = v.room_id WHERE v.id = ?",
    [id],
  );
  if (!row?.image) return new Response("Not found", { status: 404 });
  if (row.status !== "approved" && row.status !== "superseded") {
    const u = await currentUser();
    if (!u || (u.id !== row.owner_id && u.role !== "admin")) return new Response("Not found", { status: 404 });
  }
  return new Response(new Uint8Array(row.image), {
    headers: { "content-type": "image/png", "cache-control": row.status === "approved" ? "public, max-age=3600" : "private, no-store" },
  });
}
