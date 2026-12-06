import { chatLog, respond, say } from "@/lib/social";

/** GET ?room= the last hour of chat on an island; POST { visitor, name, roomId, text } says something there */
export async function GET(req: Request) {
  return respond(async () => ({ lines: await chatLog(new URL(req.url).searchParams.get("room") ?? "") }));
}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(() => say(b));
}
