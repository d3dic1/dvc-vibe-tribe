import { NextResponse } from "next/server";
import { createSession, hashPassword } from "@/lib/auth";
import { q1, run, now, uid } from "@/lib/db";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const username = String(b.username ?? "").trim().toLowerCase();
  const email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  const name = String(b.name ?? "").trim().slice(0, 60);
  if (!/^[a-z0-9][a-z0-9-]{2,23}$/.test(username))
    return NextResponse.json({ error: "Usernames are 3 to 24 letters, numbers or dashes." }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: "Use a password of at least 8 characters." }, { status: 400 });
  if (await q1("SELECT 1 FROM users WHERE username = ?", [username]))
    return NextResponse.json({ error: "That username is taken. Pick another." }, { status: 409 });
  const id = uid("usr_");
  await run(
    "INSERT INTO users (id, username, email, display_name, password_hash, role, is_member, created_at) VALUES (?, ?, ?, ?, ?, 'member', 0, ?)",
    [id, username, email, name || null, hashPassword(password), now()],
  );
  await createSession(id);
  return NextResponse.json({ ok: true });
}
