import { ImageResponse } from "next/og";
import { listPublicRooms } from "@/lib/rooms";
import { towerTiles } from "@/components/world/layout";
import { IslandArt } from "@/components/IslandArt";

export const dynamic = "force-dynamic";
export const alt = "An island on Vibe Tribe";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** the picture a shared profile link shows in chats and feeds: the island, its name and tagline */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = (await listPublicRooms()).find((x) => x.slug === slug);
  const name = r?.profile.name ?? "Vibe Tribe";
  const tagline = r?.profile.tagline ?? "A floating world of makers and their work.";
  const accent = r?.spec?.accent ?? "#FFB547";
  const who = r ? [r.profile.owner, r.profile.location ?? r.profile.country].filter(Boolean).join(", ") : "";
  const tiers = r ? towerTiles(r.net) : 1;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "linear-gradient(160deg, #2D2346 0%, #4B3F78 55%, #A9B8EF 100%)", color: "#FFFDF9", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 0 64px 72px", width: 700 }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 30, letterSpacing: 1, opacity: 0.9 }}>
            <div style={{ width: 18, height: 18, borderRadius: 9, background: accent, marginRight: 14 }} />
            Vibe Tribe
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: name.length > 18 ? 72 : 92, fontWeight: 700, lineHeight: 1.02 }}>{name}</div>
            <div style={{ fontSize: 36, lineHeight: 1.3, marginTop: 22, opacity: 0.92 }}>{tagline.length > 110 ? `${tagline.slice(0, 108)}…` : tagline}</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, opacity: 0.8 }}>{who ? `${who}. ` : ""}Walk over and say hi.</div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", position: "relative" }}>
          <IslandArt accent={accent} tiers={tiers} width={400} />
        </div>
      </div>
    ),
    size,
  );
}
