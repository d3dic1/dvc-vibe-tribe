import "server-only";
import { cookies } from "next/headers";
import crypto from "node:crypto";
import { q1, run, now, uid } from "./db";

export type User = {
  id: string;
  username: string;
  email: string;
  display_name: string | null;
  role: "member" | "admin";
  is_member: number;
  paid_at: string | null;
};

const COOKIE = "vt_session";

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const h = crypto.scryptSync(pw, salt, 32).toString("hex");
  return `${salt}:${h}`;
}

export function checkPassword(pw: string, stored: string): boolean {
  const [salt, h] = stored.split(":");
  if (!salt || !h) return false;
  const got = crypto.scryptSync(pw, salt, 32);
  const want = Buffer.from(h, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string) {
  const token = crypto.randomBytes(24).toString("base64url");
  await run("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)", [sha256(token), userId, now()]);
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await run("DELETE FROM sessions WHERE token = ?", [sha256(t)]);
  jar.delete(COOKIE);
}

const USER_COLS = "u.id, u.username, u.email, u.display_name, u.role, u.is_member, u.paid_at";

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (!t) return null;
  return q1<User>(`SELECT ${USER_COLS} FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`, [sha256(t)]);
}

/* ---------- agent keys (API keys and MCP link tokens) ---------- */

export type KeyKind = "api" | "mcp";

export async function issueKey(userId: string, kind: KeyKind, label?: string) {
  const secret = `vt_${kind}_${crypto.randomBytes(20).toString("base64url")}`;
  const id = uid("key_");
  await run(
    "INSERT INTO keys (id, user_id, kind, label, key_hash, prefix, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, userId, kind, label ?? null, sha256(secret), secret.slice(0, 12), now()],
  );
  return { id, secret };
}

export async function userFromKey(secret: string | null | undefined): Promise<(User & { key_kind: KeyKind }) | null> {
  if (!secret) return null;
  const row = await q1<User & { key_kind: KeyKind; key_id: string }>(
    `SELECT ${USER_COLS}, k.kind AS key_kind, k.id AS key_id FROM keys k JOIN users u ON u.id = k.user_id
     WHERE k.key_hash = ? AND k.revoked_at IS NULL`,
    [sha256(secret)],
  );
  if (!row) return null;
  await run("UPDATE keys SET last_used_at = ? WHERE id = ?", [now(), row.key_id]);
  return row;
}

export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (h?.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return req.headers.get("x-api-key");
}

/** Records that a real agent connection happened; this unlocks the three build routes. */
export async function recordConnection(userId: string, kind: KeyKind, agent?: string | null) {
  const t = now();
  await run(
    `INSERT INTO connections (user_id, kind, agent, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, kind) DO UPDATE SET last_seen = excluded.last_seen, agent = COALESCE(excluded.agent, connections.agent)`,
    [userId, kind, agent ?? null, t, t],
  );
}

export async function connectionsFor(userId: string) {
  const { q } = await import("./db");
  return q<{ kind: KeyKind; agent: string | null; first_seen: string; last_seen: string }>(
    "SELECT kind, agent, first_seen, last_seen FROM connections WHERE user_id = ?",
    [userId],
  );
}
