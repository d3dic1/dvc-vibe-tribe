import "server-only";
import { currentUser } from "./auth";
import { getTrails, listPublicRooms, myVotes } from "./rooms";
import type { Viewer } from "@/components/WorldMap";

export async function worldData() {
  const [rooms, trails, user] = await Promise.all([listPublicRooms(), getTrails(), currentUser()]);
  const viewer: Viewer = user
    ? { username: user.username, displayName: user.display_name, isAdmin: user.role === "admin", isMember: Boolean(user.is_member) }
    : null;
  const votes = user ? await myVotes(user.id) : {};
  return { rooms, trails: trails.map((t) => ({ ...t, count: Number(t.count) })), viewer, votes };
}
