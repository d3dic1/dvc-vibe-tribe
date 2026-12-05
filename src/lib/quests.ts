import "server-only";
import { q, q1, run, now, uid, logEvent } from "./db";
import { roomForOwner } from "./rooms";

/**
 * Courier quests. An owner asks the tribe for an introduction ("looking for a designer who knows
 * Webflow"). A visitor picks the ask up as a parcel, walks it to an island that fits and delivers it.
 * Both owners then find an introduction in their guestbook.
 */

export type Quest = { id: string; roomId: string; ask: string; createdAt: string; deliveries: number };

export class QuestError extends Error {}

export async function listOpenQuests(): Promise<Quest[]> {
  const rows = await q<{ id: string; room_id: string; ask: string; created_at: string; n: number }>(
    `SELECT qu.id, qu.room_id, qu.ask, qu.created_at, (SELECT COUNT(*) FROM deliveries d WHERE d.quest_id = qu.id) AS n
     FROM quests qu JOIN rooms r ON r.id = qu.room_id
     WHERE qu.closed_at IS NULL AND r.gx IS NOT NULL ORDER BY qu.created_at DESC`,
  );
  return rows.map((r) => ({ id: r.id, roomId: r.room_id, ask: r.ask, createdAt: r.created_at, deliveries: Number(r.n) }));
}

/** an owner has one open ask at a time; a new one replaces it */
export async function postQuest(ownerId: string, ask: string) {
  const room = await roomForOwner(ownerId);
  if (!room?.approved_version_id) throw new QuestError("Your room needs to be on the map before you can ask the tribe.");
  const text = ask.trim().replace(/\s+/g, " ");
  if (text.length < 8) throw new QuestError("Say who you are looking for in a few words, such as \"a designer who knows Webflow\".");
  await run("UPDATE quests SET closed_at = ? WHERE room_id = ? AND closed_at IS NULL", [now(), room.id]);
  const id = uid("qst_");
  await run("INSERT INTO quests (id, room_id, ask, created_at) VALUES (?, ?, ?, ?)", [id, room.id, text.slice(0, 120), now()]);
  return { id };
}

export async function closeQuest(ownerId: string) {
  const room = await roomForOwner(ownerId);
  if (room) await run("UPDATE quests SET closed_at = ? WHERE room_id = ? AND closed_at IS NULL", [now(), room.id]);
}

export async function myQuest(ownerId: string) {
  const room = await roomForOwner(ownerId);
  if (!room) return null;
  const r = await q1<{ id: string; ask: string; created_at: string }>("SELECT id, ask, created_at FROM quests WHERE room_id = ? AND closed_at IS NULL", [room.id]);
  if (!r) return null;
  const d = await q<{ to_room_id: string; courier: string; created_at: string; slug: string }>(
    "SELECT d.to_room_id, d.courier, d.created_at, r.slug FROM deliveries d JOIN rooms r ON r.id = d.to_room_id WHERE d.quest_id = ? ORDER BY d.created_at DESC",
    [r.id],
  );
  return { id: r.id, ask: r.ask, createdAt: r.created_at, deliveries: d };
}

const nameOf = async (roomId: string) => {
  const r = await q1<{ profile: string; slug: string }>(
    "SELECT v.profile, r.slug FROM rooms r JOIN room_versions v ON v.id = r.approved_version_id WHERE r.id = ? AND r.gx IS NOT NULL",
    [roomId],
  );
  return r ? { name: (JSON.parse(r.profile) as { name: string }).name, slug: r.slug } : null;
};

export async function deliverQuest(questId: string, toRoomId: string, courierName: string, visitor: string | null) {
  const quest = await q1<{ id: string; room_id: string; ask: string }>("SELECT id, room_id, ask FROM quests WHERE id = ? AND closed_at IS NULL", [questId]);
  if (!quest) throw new QuestError("That ask has been closed by its owner.");
  if (quest.room_id === toRoomId) throw new QuestError("Carry it to a different island, one that could help.");
  const [from, to] = await Promise.all([nameOf(quest.room_id), nameOf(toRoomId)]);
  if (!from || !to) throw new QuestError("That island is not on the map.");
  const courier = courierName.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 24) || "A visitor";
  if (visitor && (await q1("SELECT 1 FROM deliveries WHERE quest_id = ? AND to_room_id = ? AND visitor = ?", [questId, toRoomId, visitor])))
    throw new QuestError(`You already brought this ask to ${to.name}.`);
  const t = now();
  await run("INSERT INTO deliveries (id, quest_id, to_room_id, courier, visitor, created_at) VALUES (?, ?, ?, ?, ?, ?)", [uid("dlv_"), questId, toRoomId, courier, visitor, t]);
  // the introduction lands in both guestbooks
  const sign = `${courier}, courier`;
  await run("INSERT INTO guestbook (id, room_id, name, text, created_at) VALUES (?, ?, ?, ?, ?)", [
    uid("gb_"),
    quest.room_id,
    sign,
    `I carried your ask "${quest.ask}" to ${to.name}. Meet them at /p/${to.slug}`.slice(0, 200),
    t,
  ]);
  await run("INSERT INTO guestbook (id, room_id, name, text, created_at) VALUES (?, ?, ?, ?, ?)", [
    uid("gb_"),
    toRoomId,
    sign,
    `${from.name} is looking for "${quest.ask}". I think that could be you. Say hi at /p/${from.slug}`.slice(0, 200),
    t,
  ]);
  await logEvent("delivery", toRoomId, visitor ? visitor.slice(0, 8) : null, { from: quest.room_id });
  return { from: from.name, to: to.name };
}
