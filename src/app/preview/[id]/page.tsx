import { notFound, redirect } from "next/navigation";
import WorldMap from "@/components/WorldMap";
import { currentUser } from "@/lib/auth";
import { canEditRoom, choosePlot, getTrails, getVersion, listPublicRooms, type PublicRoom } from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** Private preview of a draft, placed where it would land on the map. Owner and admins only. */
export default async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/login?next=/preview/${id}`);
  const v = await getVersion(id);
  const mine = v ? await canEditRoom(user.id, v.roomId) : false;
  if (!v || (!mine && user.role !== "admin")) notFound();
  const rooms = await listPublicRooms();
  const existing = rooms.find((r) => r.id === v.roomId);
  const [gx, gy] = existing ? [existing.gx, existing.gy] : await choosePlot(v.spec?.preferNeighbor);
  const draft: PublicRoom = {
    id: v.roomId,
    slug: v.slug,
    gx,
    gy,
    versionId: v.id,
    spec: v.spec,
    hasImage: v.hasImage,
    profile: v.profile,
    net: existing?.net ?? 0,
    approvedAt: existing?.approvedAt ?? null,
    beacon: null,
    updates: existing?.updates ?? [],
  };
  const all = existing ? rooms.map((r) => (r.id === v.roomId ? draft : r)) : [...rooms, draft];
  const label = v.status === "approved" ? "Approved version" : v.status === "submitted" ? "In review" : "Private draft";
  return (
    <WorldMap
      rooms={all}
      trails={(await getTrails()).map((t) => ({ ...t, count: Number(t.count) }))}
      viewer={{ username: user.username, displayName: user.display_name, isAdmin: user.role === "admin", isMember: Boolean(user.is_member), roomId: null }}
      myVotes={{}}
      preview={{ roomId: v.roomId, versionId: v.id, live: mine, banner: `${label} preview. Only the owner and admins can see this.` }}
    />
  );
}
