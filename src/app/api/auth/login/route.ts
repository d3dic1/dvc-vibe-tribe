import { NextResponse } from "next/server";
import { checkPassword, createSession } from "@/lib/auth";
import { q1 } from "@/lib/db";

export async function POST(req: Request) {
  const { username, password } = await req.json().catch(() => ({}));
  const u = await q1<{ id: string; password_hash: string }>("SELECT id, password_hash FROM users WHERE username = ? OR email = ?", [
    String(username ?? "").trim().toLowerCase(),
    String(username ?? "").trim().toLowerCase(),
  ]);
  if (!u || !checkPassword(String(password ?? ""), u.password_hash))
    return NextResponse.json({ error: "That username and password don't match. Check both and try again." }, { status: 401 });
  await createSession(u.id);
  return NextResponse.json({ ok: true });
}
