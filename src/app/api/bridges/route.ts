import { bridges } from "@/lib/alive";

/** GET matchmaker bridges: suggested pairs with the reason, and the ones both owners built */
export async function GET() {
  return Response.json({ bridges: await bridges() });
}
