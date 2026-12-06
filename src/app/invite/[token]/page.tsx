import Link from "next/link";
import { DocTop } from "@/components/DocTop";
import { currentUser } from "@/lib/auth";
import { inviteInfo } from "@/lib/social";
import { listPublicRooms } from "@/lib/rooms";
import { AcceptInvite } from "@/components/AcceptInvite";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join an island on Vibe Tribe", robots: { index: false } };

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [user, info] = await Promise.all([currentUser(), inviteInfo(token)]);
  const expired = !info || Boolean(info.used_by) || Date.parse(info.created_at) < Date.now() - 7 * 864e5;
  const room = info ? (await listPublicRooms()).find((r) => r.id === info.room_id) : null;
  const name = room?.profile.name ?? "their room";
  return (
    <div className="doc">
      <DocTop user={user} />
      <main className="doc-main narrow">
        {expired ? (
          <>
            <h1>This invite has run out</h1>
            <p className="lede">Invite links work once, for seven days. Ask the owner for a new one.</p>
            <Link className="lit" href="/">
              Back to the map
            </Link>
          </>
        ) : (
          <>
            <h1>{info!.owner} invited you to build {name}</h1>
            <p className="lede">As a collaborator you can build drafts of the room with your own agent and send them for review. The owner stays in charge and can remove you at any time.</p>
            {user ? (
              <AcceptInvite token={token} />
            ) : (
              <p>
                <Link className="lit" href={`/join?next=/invite/${token}`}>
                  Create an account
                </Link>{" "}
                <Link className="ghost" href={`/login?next=/invite/${token}`}>
                  Sign in
                </Link>
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
