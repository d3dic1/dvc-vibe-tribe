import { redirect } from "next/navigation";
import { connectionsFor, currentUser } from "@/lib/auth";
import { versionsForOwner } from "@/lib/rooms";
import { q } from "@/lib/db";
import { DocTop } from "@/components/DocTop";
import StudioClient from "@/components/StudioClient";

export const dynamic = "force-dynamic";

export default async function Studio() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/studio");
  const [connections, { room, versions }, keys] = await Promise.all([
    connectionsFor(user.id),
    versionsForOwner(user.id),
    q<{ kind: string; prefix: string; created_at: string; last_used_at: string | null }>(
      "SELECT kind, prefix, created_at, last_used_at FROM keys WHERE user_id = ? AND revoked_at IS NULL",
      [user.id],
    ),
  ]);
  return (
    <div className="doc">
      <DocTop user={user} />
      <main className="doc-main">
        <StudioClient
          user={{ id: user.id, username: user.username, isMember: Boolean(user.is_member), paid: Boolean(user.paid_at) }}
          initial={{ connections, room, versions, keys }}
        />
      </main>
    </div>
  );
}
