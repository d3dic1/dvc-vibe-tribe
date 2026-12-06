import { collection, deleteCollection, myCollections, respond, saveCollection } from "@/lib/social";

/** GET ?slug= one public collection, or ?visitor= your own; POST { action: "save" | "delete", ... } */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  return respond(async () => (u.get("slug") ? { collection: await collection(u.get("slug")!) } : { collections: await myCollections(u.get("visitor") ?? "") }));
}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(() => (b.action === "delete" ? deleteCollection(String(b.visitor ?? ""), String(b.id ?? "")) : saveCollection(b)));
}
