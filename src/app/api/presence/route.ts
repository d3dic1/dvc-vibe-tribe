import { NextResponse } from "next/server";
import { q, q1, run, now, logEvent } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { ownerSeen, ownersOnline } from "@/lib/alive";
import { claim, step } from "@/lib/social";

const EMOTES = ["wave", "cheer", "yes", "sit"];

const AVATARS = /^[a-z-]{2,20}$/;

/** Heartbeat for the walkable world: stores where you stand, returns everyone else seen in the last 20 seconds. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const visitor = typeof body.visitor === "string" ? body.visitor.slice(0, 64) : null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-500, Math.min(500, v)) : null);
  if (visitor) {
    await run(
      `INSERT INTO presence (visitor_id, room_id, last_seen, x, z, avatar, name) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(visitor_id) DO UPDATE SET room_id = excluded.room_id, last_seen = excluded.last_seen,
         x = excluded.x, z = excluded.z, avatar = excluded.avatar, name = excluded.name`,
      [
        visitor,
        typeof body.room === "string" ? body.room.slice(0, 64) : null,
        now(),
        num(body.x),
        num(body.z),
        typeof body.avatar === "string" && AVATARS.test(body.avatar) ? body.avatar : null,
        typeof body.name === "string" ? body.name.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 24) || null : null,
      ],
    );
  }
  if (visitor && visitor.length >= 16) {
    // claim this visitor's short id early, before anyone can write to it; and leave a ghost footprint
    await claim(visitor).catch(() => {});
    await step(visitor, body.x, body.z).catch(() => {});
  }
  // a signed-in owner on the map or in Your room lights the lantern on their island
  const user = await currentUser().catch(() => null);
  if (user) await ownerSeen(user.id);
  if (visitor && typeof body.emote === "string" && EMOTES.includes(body.emote)) await logEvent("emote", null, visitor.slice(0, 8), { emote: body.emote });

  // shared moments since this visitor last asked; the first call only learns where the log ends
  const after = typeof body.after === "number" && Number.isFinite(body.after) ? body.after : null;
  const last = await q1<{ id: number }>("SELECT MAX(id) AS id FROM events");
  const cursor = Number(last?.id ?? 0);
  const events =
    after === null
      ? []
      : (await q<{ id: number; kind: string; room_id: string | null; actor: string | null; data: string | null }>(
          "SELECT id, kind, room_id, actor, data FROM events WHERE id > ? ORDER BY id LIMIT 40",
          [after],
        )).map((e) => {
          let data: Record<string, unknown> = {};
          try {
            data = JSON.parse(e.data ?? "{}");
          } catch {}
          return { id: Number(e.id), kind: e.kind, roomId: e.room_id, actor: e.actor, data };
        });
  // a quiet hour (no votes, notes or launches) brings soft rain
  const busy = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM events WHERE kind NOT IN (?, ?) AND created_at > ?", ["emote", "agent", new Date(Date.now() - 3600_000).toISOString()]);

  const since = new Date(Date.now() - 60_000).toISOString();
  const r = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM presence WHERE last_seen > ?", [since]);
  const recent = new Date(Date.now() - 20_000).toISOString();
  const others = await q<{ visitor_id: string; x: number | null; z: number | null; avatar: string | null; name: string | null }>(
    "SELECT visitor_id, x, z, avatar, name FROM presence WHERE last_seen > ? AND x IS NOT NULL AND visitor_id != ? ORDER BY last_seen DESC LIMIT 24",
    [recent, visitor ?? ""],
  );
  return NextResponse.json({
    online: Number(r?.n ?? 0),
    cursor,
    events,
    quiet: Number(busy?.n ?? 0) === 0,
    owners: await ownersOnline(),
    // ids are hashed-short so visitors never see each other's raw ids
    others: others.map((o) => ({ id: o.visitor_id.slice(0, 8), x: o.x, z: o.z, avatar: o.avatar ?? "casual-m", name: o.name })),
  });
}
