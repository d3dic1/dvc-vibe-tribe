import "server-only";
import { currentUser } from "./auth";
import { getTrails, listPublicRooms, myVotes, roomForOwner } from "./rooms";
import type { Viewer } from "@/components/WorldMap";

export async function worldData() {
  const [rooms, trails, user] = await Promise.all([listPublicRooms(), getTrails(), currentUser()]);
  const own = user ? await roomForOwner(user.id) : null;
  const viewer: Viewer = user
    ? { username: user.username, displayName: user.display_name, isAdmin: user.role === "admin", isMember: Boolean(user.is_member), roomId: own && own.gx != null ? own.id : null }
    : null;
  const votes = user ? await myVotes(user.id) : {};
  return { rooms, trails: trails.map((t) => ({ ...t, count: Number(t.count) })), viewer, votes };
}
