import WorldMap from "@/components/WorldMap";
import { worldData } from "@/lib/view";

export const dynamic = "force-dynamic";

export default async function Home() {
  const d = await worldData();
  return <WorldMap rooms={d.rooms} trails={d.trails} viewer={d.viewer} myVotes={d.votes} />;
}
