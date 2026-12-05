import { cardArtOf } from "@/lib/cards";

/** GET ?id= serves a card's own art, so it can travel with the card when it's traded */
export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  const a = Number.isInteger(id) ? await cardArtOf(id) : null;
  if (!a) return new Response("No art for that card.", { status: 404 });
  return new Response(new Uint8Array(a.bytes), { headers: { "content-type": a.type, "cache-control": "public, max-age=31536000, immutable" } });
}
