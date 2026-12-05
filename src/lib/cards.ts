import "server-only";
import { q, q1, run, now, logEvent } from "./db";

/**
 * Trading cards on the server. Collecting is recorded so every card can carry real facts:
 * its serial number (the nth card ever collected of that island), the edition (which approved
 * version of the island it shows), the votes the island had that day, and the owner's signature.
 */

export const VARIANTS = ["day", "golden", "night", "rain", "snow", "storm", "launch", "rainbow", "whale"] as const;
export type Variant = (typeof VARIANTS)[number];

export class CardError extends Error {}

export type CardFacts = {
  id: number;
  roomId: string;
  variant: Variant;
  serial: number;
  edition: number;
  versionId: string | null;
  votes: number;
  at: string;
  signedAt: string | null;
  signedBy: string | null;
  signNote: string | null;
  /** slot in the holder's tribe, 1-5, or null */
  pin: number | null;
  /** the card's own art, which travels with it when it's traded */
  art: string | null;
};

export type Row = { id: number; room_id: string; version_id: string | null; visitor: string; name: string | null; variant: string; votes: number; created_at: string; signed_at: string | null; sign_note: string | null; pin: number | null; has_art: number };

/** every column but the art itself, which is served on its own */
export const COLS = "id, room_id, version_id, visitor, name, variant, votes, created_at, signed_at, sign_note, pin, art IS NOT NULL AS has_art";

async function editionOf(roomId: string, versionId: string | null) {
  if (!versionId) return 1;
  const v = await q1<{ reviewed_at: string | null }>("SELECT reviewed_at FROM room_versions WHERE id = ?", [versionId]);
  if (!v?.reviewed_at) return 1;
  const r = await q1<{ n: number }>(
    "SELECT COUNT(*) AS n FROM room_versions WHERE room_id = ? AND status IN ('approved', 'superseded') AND reviewed_at <= ?",
    [roomId, v.reviewed_at],
  );
  return Math.max(1, Number(r?.n ?? 1));
}

export async function facts(row: Row, owner: string | null): Promise<CardFacts> {
  const s = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM card_collects WHERE room_id = ? AND id <= ?", [row.room_id, row.id]);
  return {
    id: Number(row.id),
    roomId: row.room_id,
    variant: row.variant as Variant,
    serial: Number(s?.n ?? 1),
    edition: await editionOf(row.room_id, row.version_id),
    versionId: row.version_id,
    votes: Number(row.votes),
    at: row.created_at,
    signedAt: row.signed_at,
    signedBy: row.signed_at ? owner : null,
    signNote: row.sign_note,
    pin: row.pin == null ? null : Number(row.pin),
    art: Number(row.has_art) ? `/api/cards/art?id=${Number(row.id)}` : null,
  };
}

export async function ownerName(roomId: string) {
  const r = await q1<{ display_name: string | null; username: string }>(
    "SELECT u.display_name, u.username FROM rooms r JOIN users u ON u.id = r.owner_id WHERE r.id = ?",
    [roomId],
  );
  return r ? r.display_name || r.username : null;
}

async function netVotes(roomId: string) {
  const r = await q1<{ n: number }>(
    `SELECT COALESCE(SUM(value), 0) AS n FROM (
       SELECT value FROM votes WHERE room_id = ? UNION ALL SELECT value FROM vote_bonus WHERE room_id = ?)`,
    [roomId, roomId],
  );
  return Number(r?.n ?? 0);
}

/** a card's art: a small JPEG or PNG data URL, as the client makes it */
function cleanArt(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 160_000) return null;
  return /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null;
}

export async function collectCard(input: { roomId: unknown; visitor: unknown; name: unknown; variant: unknown; art?: unknown }): Promise<CardFacts> {
  const roomId = String(input.roomId ?? "");
  const visitor = String(input.visitor ?? "").slice(0, 64);
  const variant = String(input.variant ?? "day") as Variant;
  if (!visitor) throw new CardError("Missing visitor.");
  if (!VARIANTS.includes(variant)) throw new CardError("Unknown card variant.");
  const room = await q1<{ id: string; approved_version_id: string | null; gx: number | null }>("SELECT id, approved_version_id, gx FROM rooms WHERE id = ?", [roomId]);
  if (!room || room.gx == null || !room.approved_version_id) throw new CardError("That island is not on the map.");
  const name = typeof input.name === "string" ? input.name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 24) || null : null;
  const art = cleanArt(input.art);
  await run(
    `INSERT INTO card_collects (room_id, version_id, visitor, name, variant, votes, created_at, art) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(room_id, visitor, variant) DO UPDATE SET art = COALESCE(card_collects.art, excluded.art)`,
    [roomId, room.approved_version_id, visitor, name, variant, await netVotes(roomId), now(), art],
  );
  const row = await q1<Row>(`SELECT ${COLS} FROM card_collects WHERE room_id = ? AND visitor = ? AND variant = ?`, [roomId, visitor, variant]);
  if (!row) throw new CardError("The card was not saved. Try again.");
  const { earn } = await import("./alive");
  await earn(visitor, "card", String(row.id));
  return facts(row, await ownerName(roomId));
}

/** a visitor's whole collection, with current serials, editions and signatures */
export async function myCards(visitor: string): Promise<CardFacts[]> {
  if (!visitor) return [];
  const rows = await q<Row>(`SELECT ${COLS} FROM card_collects WHERE visitor = ? ORDER BY id`, [visitor.slice(0, 64)]);
  const names = new Map<string, string | null>();
  const out: CardFacts[] = [];
  for (const r of rows) {
    if (!names.has(r.room_id)) names.set(r.room_id, await ownerName(r.room_id));
    out.push(await facts(r, names.get(r.room_id) ?? null));
  }
  return out;
}

/** a card's art, for the card's own page and for whoever holds it after a trade */
export async function cardArtOf(id: number) {
  const r = await q1<{ art: string | null }>("SELECT art FROM card_collects WHERE id = ?", [id]);
  const m = r?.art?.match(/^data:(image\/(?:jpeg|png));base64,(.+)$/);
  return m ? { type: m[1], bytes: Buffer.from(m[2], "base64") } : null;
}

/* ---------- the owner's side: who collected my card, and signing them ---------- */

export async function collectorsFor(ownerId: string) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ?", [ownerId]);
  if (!room) return { total: 0, cards: [] };
  const rows = await q<{ id: number; name: string | null; variant: string; created_at: string; signed_at: string | null; sign_note: string | null }>(
    "SELECT id, name, variant, created_at, signed_at, sign_note FROM card_collects WHERE room_id = ? ORDER BY id DESC LIMIT 60",
    [room.id],
  );
  const t = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM card_collects WHERE room_id = ?", [room.id]);
  return { total: Number(t?.n ?? 0), cards: rows.map((r) => ({ ...r, id: Number(r.id) })) };
}

export async function signCards(ownerId: string, ids: number[] | "all", note: string | null) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ?", [ownerId]);
  if (!room) throw new CardError("You don't have an island yet.");
  const n = note ? note.trim().slice(0, 40) || null : null;
  const t = now();
  let signed: { visitor: string }[];
  if (ids === "all") {
    signed = await q<{ visitor: string }>("SELECT DISTINCT visitor FROM card_collects WHERE room_id = ? AND signed_at IS NULL", [room.id]);
    await run("UPDATE card_collects SET signed_at = ?, sign_note = ? WHERE room_id = ? AND signed_at IS NULL", [t, n, room.id]);
  } else {
    const list = ids.filter((x) => Number.isInteger(x)).slice(0, 60);
    if (!list.length) return { signed: 0 };
    const marks = list.map(() => "?").join(",");
    signed = await q<{ visitor: string }>(`SELECT DISTINCT visitor FROM card_collects WHERE room_id = ? AND id IN (${marks}) AND signed_at IS NULL`, [room.id, ...list]);
    await run(`UPDATE card_collects SET signed_at = ?, sign_note = ? WHERE room_id = ? AND id IN (${marks}) AND signed_at IS NULL`, [t, n, room.id, ...list]);
  }
  // each collector online right now sees a gold pen fly to them
  for (const s of signed.slice(0, 30)) await logEvent("signed", room.id, null, { to: s.visitor.slice(0, 8) });
  return { signed: signed.length };
}
