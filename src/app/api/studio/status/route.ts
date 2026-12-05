import { connectionsFor } from "@/lib/auth";
import { sessionRoute } from "@/lib/session";
import { versionsForOwner } from "@/lib/rooms";

export const GET = sessionRoute(async ({ user }) => {
  const [connections, { room, versions }] = await Promise.all([connectionsFor(user.id), versionsForOwner(user.id)]);
  return { connections, room, versions };
});
