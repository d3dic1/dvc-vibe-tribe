import type { Metadata } from "next";
import { notFound } from "next/navigation";
import WorldMap from "@/components/WorldMap";
import { worldData } from "@/lib/view";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { rooms } = await worldData();
  const r = rooms.find((x) => x.slug === slug);
  if (!r) return { title: "Vibe Tribe" };
  return { title: `${r.profile.name} on Vibe Tribe`, description: r.profile.tagline, openGraph: { title: `${r.profile.name} on Vibe Tribe`, description: r.profile.tagline, type: "profile" }, twitter: { card: "summary_large_image" } };
}

export default async function ProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await worldData();
  if (!d.rooms.some((r) => r.slug === slug)) notFound();
  return <WorldMap rooms={d.rooms} trails={d.trails} viewer={d.viewer} myVotes={d.votes} initialSlug={slug} />;
}
