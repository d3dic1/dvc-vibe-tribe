import { supporters } from "@/lib/alive";

/** GET ?room= a room's supporter wall */
export async function GET(req: Request) {
  return Response.json(await supporters(new URL(req.url).searchParams.get("room") ?? ""));
}
