import { mailbox, readMail, respond, sendMessage } from "@/lib/social";

/** GET ?visitor= your mailbox; POST { action: "send", visitor, name, to, text } or { action: "read", visitor, from } */
export async function GET(req: Request) {
  return respond(async () => ({ messages: await mailbox(new URL(req.url).searchParams.get("visitor") ?? "") }));
}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  return respond(() => (b.action === "read" ? readMail(String(b.visitor ?? ""), String(b.from ?? "")) : sendMessage(b)));
}
