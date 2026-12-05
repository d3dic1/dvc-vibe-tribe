import { jarState } from "@/lib/alive";

/** GET the Tribe Center jar: how full it is and what it has unlocked */
export async function GET() {
  return Response.json(await jarState());
}
