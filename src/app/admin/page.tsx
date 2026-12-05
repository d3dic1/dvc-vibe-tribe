import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { reviewQueue } from "@/lib/rooms";
import { q } from "@/lib/db";
import { DocTop } from "@/components/DocTop";
import AdminQueue from "@/components/AdminQueue";
import AdminIntros from "@/components/AdminIntros";
import { pendingIntros } from "@/lib/alive";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/admin");
  if (user.role !== "admin") redirect("/");
  const queue = await reviewQueue();
  const intros = await pendingIntros();
  const recent = await q<{ id: string; status: string; reviewed_at: string; profile: string; slug: string }>(
    `SELECT v.id, v.status, v.reviewed_at, v.profile, r.slug FROM room_versions v JOIN rooms r ON r.id = v.room_id
     WHERE v.reviewed_at IS NOT NULL AND v.source != 'seed' ORDER BY v.reviewed_at DESC LIMIT 12`,
  );
  return (
    <div className="doc">
      <DocTop user={user} />
      <main className="doc-main">
        <h1>Review queue</h1>
        <p className="lede">Preview each room and profile on desktop and phone. Approve it to place it on the map, or send it back with a note.</p>
        <AdminIntros intros={intros.map((i) => ({ id: i.id, created_at: i.created_at, slug: i.slug, owner: i.owner, name: i.name }))} />
        <AdminQueue
          queue={queue.map((v) => ({ id: v.id, name: v.profile.name, owner: v.owner, source: v.source, isNew: v.isNew, submittedAt: v.submittedAt, slug: v.slug }))}
          recent={recent.map((r) => ({ id: r.id, status: r.status, at: r.reviewed_at, name: JSON.parse(r.profile).name, slug: r.slug }))}
        />
      </main>
    </div>
  );
}
