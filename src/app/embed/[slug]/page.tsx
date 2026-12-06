import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listPublicRooms } from "@/lib/rooms";
import { towerTiles } from "@/components/world/layout";
import { IslandArt } from "@/components/IslandArt";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

/** a small card of one island, for other sites to show in an iframe */
export default async function Embed({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = (await listPublicRooms()).find((x) => x.slug === slug);
  if (!r) notFound();
  const p = r.profile;
  const accent = r.spec?.accent ?? "#F4B860";
  const tiers = towerTiles(r.net);
  return (
    <main className="embed" style={{ ["--accent" as string]: accent }}>
      <a className="embed-card" href={`/p/${r.slug}`} target="_blank" rel="noopener">
        <div className="embed-art">
          {r.hasImage ? <img src={`/api/rooms/image/${r.versionId}`} alt="" /> : <IslandArt accent={accent} tiers={tiers} width={220} />}
        </div>
        <div className="embed-body">
          <b>{p.name}</b>
          <span>{p.tagline}</span>
          <em>{[p.owner, p.location ?? p.country].filter(Boolean).join(", ")}</em>
          <small>
            {tiers > 1 ? `${tiers}-tier island` : "Island"}, {r.net} net {Math.abs(r.net) === 1 ? "vote" : "votes"}
            {r.beacon ? `. Just launched: ${r.beacon.text}` : ""}
          </small>
          <span className="embed-cta">Visit on Vibe Tribe</span>
        </div>
      </a>
    </main>
  );
}
