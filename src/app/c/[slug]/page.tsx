import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocTop } from "@/components/DocTop";
import { currentUser } from "@/lib/auth";
import { collection } from "@/lib/social";
import { listPublicRooms } from "@/lib/rooms";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await collection((await params).slug);
  if (!c) return { title: "Vibe Tribe" };
  return { title: `${c.title}, a collection on Vibe Tribe`, description: c.note ?? `${c.roomIds.length} islands picked${c.curator ? ` by ${c.curator}` : ""}.` };
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [c, rooms, user] = await Promise.all([collection(slug), listPublicRooms(), currentUser()]);
  if (!c) notFound();
  const list = c.roomIds.map((id) => rooms.find((r) => r.id === id)).filter((r) => r !== undefined);
  return (
    <div className="doc">
      <DocTop user={user} />
      <main className="doc-main">
        <p className="kicker">A collection{c.curator ? ` by ${c.curator}` : ""}</p>
        <h1>{c.title}</h1>
        {c.note && <p className="lede">{c.note}</p>}
        <p>
          <Link className="lit" href={`/?c=${c.slug}`}>
            Take the tour on the map
          </Link>
        </p>
        <ol className="col-list">
          {list.map((r) => (
            <li key={r.id} style={{ ["--accent" as string]: r.spec?.accent ?? "#F4B860" }}>
              <Link href={`/p/${r.slug}`}>
                <b>{r.profile.name}</b>
                <span>{r.profile.tagline}</span>
                <em>{[r.profile.owner, r.profile.location ?? r.profile.country, r.profile.category].filter(Boolean).join(", ")}</em>
              </Link>
            </li>
          ))}
        </ol>
        {list.length < c.roomIds.length && <p className="muted">Some islands in this collection have left the map.</p>}
      </main>
    </div>
  );
}
