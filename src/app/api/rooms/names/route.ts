import { q } from "@/lib/db";

/** GET the names of the islands on the map, for the studio's lists */
export async function GET() {
  const rows = await q<{ id: string; slug: string; name: string }>(
    "SELECT r.id, r.slug, json_extract(v.profile, '$.name') AS name FROM rooms r JOIN room_versions v ON v.id = r.approved_version_id WHERE r.gx IS NOT NULL",
  );
  return Response.json({ rooms: rows });
}
