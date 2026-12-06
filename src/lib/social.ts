import "server-only";
import crypto from "node:crypto";
import { q, q1, run, now, uid, logEvent } from "./db";
import { AgentError } from "./agent";
import { roomForOwner } from "./rooms";

/**
 * Bringing people together: following islands, boosting launches, meetups with RSVPs, island chat,
 * polls, public collections, friends and messages, collaborators, crews, island of the week,
 * ghost footprints, the night market and owners' moods.
 */

export class SocialError extends AgentError {}

const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 24) || null : null);
const short = (v: string) => v.slice(0, 8);
const isShort = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{8}$/i.test(v);
const visitorOf = (v: unknown) => {
  const s = String(v ?? "").slice(0, 64);
  if (!s) throw new SocialError("Missing visitor.");
  return s;
};
/** ties a short id to the full visitor id that first used it; anyone else is refused */
export async function claim(visitor: string) {
  const v = visitor.slice(0, 64);
  if (v.length < 16) throw new SocialError("Missing visitor.");
  await run("INSERT OR IGNORE INTO visitor_keys (short, full, created_at) VALUES (?, ?, ?)", [short(v), v, now()]);
  const k = await q1<{ full: string }>("SELECT full FROM visitor_keys WHERE short = ?", [short(v)]);
  if (k?.full !== v) throw new SocialError("This visitor id is taken. Reload the page to get a new one.", 403);
  return short(v);
}
function text(v: unknown, max: number, what: string, min = 1) {
  const t = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (t.length < min) throw new SocialError(min > 1 ? `Write at least ${min} characters for the ${what}.` : `Write the ${what}.`);
  if (t.length > max) throw new SocialError(`Keep the ${what} under ${max} characters.`);
  return t;
}
const noLinks = (t: string, what: string) => {
  if (/https?:\/\/|www\./i.test(t)) throw new SocialError(`Leave links out of the ${what}.`);
  return t;
};
async function onMap(roomId: string) {
  return Boolean(await q1("SELECT 1 FROM rooms WHERE id = ? AND gx IS NOT NULL", [roomId]));
}
/** the island a signed-in owner (or collaborator) runs, on the map */
async function myIsland(userId: string) {
  const r = await roomForOwner(userId);
  if (!r || r.gx == null) throw new SocialError("Your room needs to be on the map first.");
  return r.id;
}
/** a short window in which the same visitor can't repeat an action */
async function tooSoon(kind: string, actor: string, ms: number, roomId?: string | null) {
  return Boolean(
    await q1(`SELECT 1 FROM events WHERE kind = ? AND actor = ? ${roomId ? "AND room_id = ?" : ""} AND created_at > ?`, [
      kind,
      actor,
      ...(roomId ? [roomId] : []),
      new Date(Date.now() - ms).toISOString(),
    ]),
  );
}

/* ---------- following ---------- */

export async function follow(input: { visitor: unknown; roomId: unknown; on: unknown }) {
  const visitor = visitorOf(input.visitor);
  const roomId = String(input.roomId ?? "");
  if (!(await onMap(roomId))) throw new SocialError("That island is not on the map.");
  if (input.on === false) await run("DELETE FROM follows WHERE visitor = ? AND room_id = ?", [visitor, roomId]);
  else {
    const r = await run("INSERT OR IGNORE INTO follows (visitor, room_id, created_at) VALUES (?, ?, ?)", [visitor, roomId, now()]);
    if (Number(r.rowsAffected)) await logEvent("follow", roomId, short(visitor), {});
  }
  return { following: await following(visitor), followers: await followerCount(roomId) };
}
export async function following(visitor: string) {
  return (await q<{ room_id: string }>("SELECT room_id FROM follows WHERE visitor = ? ORDER BY created_at", [visitor.slice(0, 64)])).map((r) => r.room_id);
}
export async function followerCount(roomId: string) {
  return Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM follows WHERE room_id = ?", [roomId]))?.n ?? 0);
}

/* ---------- boosting a launch ---------- */

export async function boost(input: { visitor: unknown; updateId: unknown }) {
  const visitor = visitorOf(input.visitor);
  const u = await q1<{ id: string; room_id: string; at: string | null; created_at: string }>("SELECT id, room_id, at, created_at FROM updates WHERE id = ?", [String(input.updateId ?? "")]);
  if (!u || Date.parse(u.at ?? u.created_at) > Date.now()) throw new SocialError("That launch isn't out yet.");
  const r = await run("INSERT OR IGNORE INTO boosts (update_id, visitor, created_at) VALUES (?, ?, ?)", [u.id, visitor, now()]);
  const n = await boostsOf(u.id);
  if (Number(r.rowsAffected)) await logEvent("boost", u.room_id, short(visitor), { n });
  return { boosts: n };
}
export async function boostsOf(updateId: string) {
  return Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM boosts WHERE update_id = ?", [updateId]))?.n ?? 0);
}
/** boosts per update, for every update in the list */
export async function boostMap(ids: string[]) {
  if (!ids.length) return new Map<string, number>();
  const rows = await q<{ update_id: string; n: number }>(`SELECT update_id, COUNT(*) AS n FROM boosts WHERE update_id IN (${ids.map(() => "?").join(",")}) GROUP BY update_id`, ids);
  return new Map(rows.map((r) => [r.update_id, Number(r.n)]));
}

/* ---------- meetups and RSVPs ---------- */

export type MeetupView = { id: string; roomId: string; title: string; at: string; minutes: number; going: number; names: string[]; mine?: boolean };

export async function scheduleMeetup(userId: string, input: { title: unknown; at: unknown; minutes?: unknown }) {
  const roomId = await myIsland(userId);
  const title = noLinks(text(input.title, 80, "meetup title", 4), "title");
  const at = Date.parse(String(input.at ?? ""));
  if (!Number.isFinite(at) || at < Date.now() + 60_000 || at > Date.now() + 60 * 864e5) throw new SocialError("Pick a start time between a minute and 60 days from now.");
  const minutes = Math.min(180, Math.max(15, Math.round(Number(input.minutes) || 45)));
  const upcoming = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM meetups WHERE room_id = ? AND at > ?", [roomId, now()]);
  if (Number(upcoming?.n ?? 0) >= 3) throw new SocialError("You have three meetups coming up already. Cancel one first.");
  const id = uid("meet_");
  await run("INSERT INTO meetups (id, room_id, title, at, minutes, created_at) VALUES (?, ?, ?, ?, ?, ?)", [id, roomId, title, new Date(at).toISOString(), minutes, now()]);
  await logEvent("meetup", roomId, null, { id, state: "scheduled" });
  return { id, message: "Scheduled. A flag goes up on your island and visitors can say they're coming." };
}
export async function cancelMeetup(userId: string, id: string) {
  const roomId = await myIsland(userId);
  await run("DELETE FROM rsvps WHERE meetup_id IN (SELECT id FROM meetups WHERE id = ? AND room_id = ?)", [id, roomId]);
  await run("DELETE FROM meetups WHERE id = ? AND room_id = ?", [id, roomId]);
  return { cancelled: true };
}
/** meetups that haven't finished yet, soonest first */
export async function meetups(opts: { roomId?: string; visitor?: string } = {}): Promise<MeetupView[]> {
  const rows = await q<{ id: string; room_id: string; title: string; at: string; minutes: number }>(
    `SELECT id, room_id, title, at, minutes FROM meetups WHERE datetime(at, '+' || minutes || ' minutes') > datetime('now') ${opts.roomId ? "AND room_id = ?" : ""} ORDER BY at LIMIT 20`,
    opts.roomId ? [opts.roomId] : [],
  );
  const out: MeetupView[] = [];
  for (const m of rows) {
    const rs = await q<{ name: string | null; visitor: string }>("SELECT name, visitor FROM rsvps WHERE meetup_id = ? ORDER BY created_at", [m.id]);
    out.push({
      id: m.id,
      roomId: m.room_id,
      title: m.title,
      at: m.at,
      minutes: Number(m.minutes),
      going: rs.length,
      names: rs.map((r) => r.name ?? "A visitor").slice(0, 8),
      mine: opts.visitor ? rs.some((r) => r.visitor === opts.visitor) : undefined,
    });
  }
  return out;
}
export async function rsvp(input: { visitor: unknown; name: unknown; meetupId: unknown; going: unknown }) {
  const visitor = visitorOf(input.visitor);
  const m = await q1<{ id: string; room_id: string }>("SELECT id, room_id FROM meetups WHERE id = ?", [String(input.meetupId ?? "")]);
  if (!m) throw new SocialError("That meetup was cancelled.");
  if (input.going === false) await run("DELETE FROM rsvps WHERE meetup_id = ? AND visitor = ?", [m.id, visitor]);
  else await run("INSERT OR REPLACE INTO rsvps (meetup_id, visitor, name, created_at) VALUES (?, ?, ?, ?)", [m.id, visitor, cleanName(input.name), now()]);
  return { meetups: await meetups({ roomId: m.room_id, visitor }) };
}

/* ---------- island chat: everyone standing on the same island ---------- */

export async function say(input: { visitor: unknown; name: unknown; roomId: unknown; text: unknown }) {
  const visitor = visitorOf(input.visitor);
  const roomId = String(input.roomId ?? "");
  if (!(await onMap(roomId)) && !["plaza"].includes(roomId)) throw new SocialError("Stand on an island to chat there.");
  const t = text(input.text, 140, "message");
  if (/https?:\/\//i.test(t)) throw new SocialError("Links can't go in island chat.");
  const recent = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM events WHERE kind = 'chat' AND actor = ? AND created_at > ?", [short(visitor), new Date(Date.now() - 10_000).toISOString()]);
  if (Number(recent?.n ?? 0) >= 3) throw new SocialError("Slow down a little.");
  await logEvent("chat", roomId === "plaza" ? null : roomId, short(visitor), { text: t, name: cleanName(input.name) });
  return { said: true };
}
/** the last few lines said on an island, for someone who just walked up */
export async function chatLog(roomId: string) {
  const rows = await q<{ actor: string; data: string; created_at: string }>(
    "SELECT actor, data, created_at FROM events WHERE kind = 'chat' AND room_id = ? AND created_at > ? ORDER BY id DESC LIMIT 12",
    [roomId, new Date(Date.now() - 3600_000).toISOString()],
  );
  return rows.reverse().map((r) => ({ actor: r.actor, at: r.created_at, ...(JSON.parse(r.data) as { text: string; name: string | null }) }));
}

/* ---------- polls ---------- */

export type PollView = { id: string; question: string; options: string[]; counts: number[]; total: number; mine: number | null; closed: boolean };

export async function startPoll(userId: string, input: { question: unknown; options: unknown }) {
  const roomId = await myIsland(userId);
  const question = noLinks(text(input.question, 100, "question", 6), "question");
  const options = (Array.isArray(input.options) ? input.options : []).map((o) => (typeof o === "string" ? o.trim().slice(0, 40) : "")).filter(Boolean);
  if (options.length < 2 || options.length > 4) throw new SocialError("Give two to four answers.");
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw new SocialError("Each answer needs to be different.");
  await run("UPDATE polls SET closed_at = ? WHERE room_id = ? AND closed_at IS NULL", [now(), roomId]);
  const id = uid("poll_");
  await run("INSERT INTO polls (id, room_id, question, options, created_at) VALUES (?, ?, ?, ?, ?)", [id, roomId, question, JSON.stringify(options), now()]);
  await logEvent("poll", roomId, null, { id });
  return { id, message: "Your poll is up. A board with the question stands on your island." };
}
export async function closePoll(userId: string) {
  const roomId = await myIsland(userId);
  await run("UPDATE polls SET closed_at = ? WHERE room_id = ? AND closed_at IS NULL", [now(), roomId]);
  return { closed: true };
}
/** an island's open poll, or its latest closed one for a week */
export async function pollFor(roomId: string, visitor?: string): Promise<PollView | null> {
  const p = await q1<{ id: string; question: string; options: string; closed_at: string | null }>(
    "SELECT id, question, options, closed_at FROM polls WHERE room_id = ? AND (closed_at IS NULL OR closed_at > ?) ORDER BY created_at DESC LIMIT 1",
    [roomId, new Date(Date.now() - 7 * 864e5).toISOString()],
  );
  if (!p) return null;
  const options = JSON.parse(p.options) as string[];
  const rows = await q<{ choice: number; n: number }>("SELECT choice, COUNT(*) AS n FROM poll_votes WHERE poll_id = ? GROUP BY choice", [p.id]);
  const counts = options.map((_, i) => Number(rows.find((r) => Number(r.choice) === i)?.n ?? 0));
  const mine = visitor ? await q1<{ choice: number }>("SELECT choice FROM poll_votes WHERE poll_id = ? AND visitor = ?", [p.id, visitor]) : null;
  return { id: p.id, question: p.question, options, counts, total: counts.reduce((a, b) => a + b, 0), mine: mine ? Number(mine.choice) : null, closed: Boolean(p.closed_at) };
}
/** rooms with a poll open right now: they get a board on the island */
export async function openPolls() {
  return (await q<{ room_id: string; question: string }>("SELECT room_id, question FROM polls WHERE closed_at IS NULL")).map((r) => ({ roomId: r.room_id, question: r.question }));
}
export async function votePoll(input: { visitor: unknown; pollId: unknown; choice: unknown }) {
  const visitor = visitorOf(input.visitor);
  const p = await q1<{ id: string; room_id: string; options: string; closed_at: string | null }>("SELECT id, room_id, options, closed_at FROM polls WHERE id = ?", [String(input.pollId ?? "")]);
  if (!p || p.closed_at) throw new SocialError("That poll has closed.");
  const choice = Number(input.choice);
  if (!Number.isInteger(choice) || choice < 0 || choice >= (JSON.parse(p.options) as string[]).length) throw new SocialError("Pick one of the answers.");
  await run("INSERT OR REPLACE INTO poll_votes (poll_id, visitor, choice, created_at) VALUES (?, ?, ?, ?)", [p.id, visitor, choice, now()]);
  if (!(await tooSoon("poll", short(visitor), 5000, p.room_id))) await logEvent("poll", p.room_id, short(visitor), { id: p.id });
  return { poll: await pollFor(p.room_id, visitor) };
}

/* ---------- public collections ---------- */

function slugOf(title: string) {
  const base = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "collection";
  return `${base}-${crypto.randomBytes(2).toString("hex")}`;
}
export async function saveCollection(input: { visitor: unknown; id?: unknown; title: unknown; note?: unknown; curator?: unknown; roomIds: unknown }) {
  const visitor = visitorOf(input.visitor);
  const title = noLinks(text(input.title, 60, "title", 3), "title");
  const note = typeof input.note === "string" && input.note.trim() ? noLinks(text(input.note, 200, "note"), "note") : null;
  const ids = [...new Set((Array.isArray(input.roomIds) ? input.roomIds : []).map(String))].slice(0, 12);
  const valid = ids.length ? await q<{ id: string }>(`SELECT id FROM rooms WHERE gx IS NOT NULL AND id IN (${ids.map(() => "?").join(",")})`, ids) : [];
  const keep = ids.filter((id) => valid.some((v) => v.id === id));
  if (keep.length < 2) throw new SocialError("Pick at least two islands.");
  const curator = cleanName(input.curator);
  if (input.id) {
    const c = await q1<{ id: string; slug: string }>("SELECT id, slug FROM collections WHERE id = ? AND visitor = ?", [String(input.id), visitor]);
    if (!c) throw new SocialError("That collection isn't yours.");
    await run("UPDATE collections SET title = ?, note = ?, curator = ?, room_ids = ?, updated_at = ? WHERE id = ?", [title, note, curator, JSON.stringify(keep), now(), c.id]);
    return { id: c.id, slug: c.slug };
  }
  const mine = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM collections WHERE visitor = ?", [visitor]);
  if (Number(mine?.n ?? 0) >= 10) throw new SocialError("You have ten collections already.");
  const id = uid("col_");
  const slug = slugOf(title);
  await run("INSERT INTO collections (id, slug, visitor, title, note, curator, room_ids, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, slug, visitor, title, note, curator, JSON.stringify(keep), now(), now()]);
  return { id, slug };
}
export async function deleteCollection(visitor: string, id: string) {
  await run("DELETE FROM collections WHERE id = ? AND visitor = ?", [id, visitor.slice(0, 64)]);
  return { deleted: true };
}
export type CollectionView = { id: string; slug: string; title: string; note: string | null; curator: string | null; roomIds: string[]; updatedAt: string };
const shapeCol = (c: { id: string; slug: string; title: string; note: string | null; curator: string | null; room_ids: string; updated_at: string }): CollectionView => ({
  id: c.id,
  slug: c.slug,
  title: c.title,
  note: c.note,
  curator: c.curator,
  roomIds: JSON.parse(c.room_ids),
  updatedAt: c.updated_at,
});
export async function collection(slug: string) {
  const c = await q1<Parameters<typeof shapeCol>[0]>("SELECT id, slug, title, note, curator, room_ids, updated_at FROM collections WHERE slug = ?", [slug]);
  return c ? shapeCol(c) : null;
}
export async function myCollections(visitor: string) {
  return (await q<Parameters<typeof shapeCol>[0]>("SELECT id, slug, title, note, curator, room_ids, updated_at FROM collections WHERE visitor = ? ORDER BY updated_at DESC", [visitor.slice(0, 64)])).map(shapeCol);
}

/* ---------- friends ---------- */

const pair = (x: string, y: string) => (x < y ? [x, y] : [y, x]);

export async function askFriend(input: { visitor: unknown; name: unknown; to: unknown; toName?: unknown }) {
  const me = await claim(visitorOf(input.visitor));
  if (!isShort(input.to) || input.to === me) throw new SocialError("That visitor has left.");
  const to = input.to;
  const [a, b] = pair(me, to);
  const name = cleanName(input.name);
  const existing = await q1<{ asked_by: string; accepted_at: string | null }>("SELECT asked_by, accepted_at FROM friends WHERE a = ? AND b = ?", [a, b]);
  if (existing?.accepted_at) return { state: "friends" };
  if (existing && existing.asked_by !== me) return answerFriend({ visitor: input.visitor, name: input.name, other: to, yes: true });
  const names = a === me ? [name, cleanName(input.toName)] : [cleanName(input.toName), name];
  await run("INSERT OR IGNORE INTO friends (a, b, a_name, b_name, asked_by, created_at) VALUES (?, ?, ?, ?, ?, ?)", [a, b, names[0], names[1], me, now()]);
  await logEvent("friend", null, me, { to, state: "asked", name });
  return { state: "asked" };
}
export async function answerFriend(input: { visitor: unknown; name: unknown; other: unknown; yes: unknown }) {
  const me = await claim(visitorOf(input.visitor));
  if (!isShort(input.other)) throw new SocialError("That request has gone.");
  const [a, b] = pair(me, input.other);
  const f = await q1<{ asked_by: string; accepted_at: string | null }>("SELECT asked_by, accepted_at FROM friends WHERE a = ? AND b = ?", [a, b]);
  if (!f || f.asked_by === me) throw new SocialError("That request has gone.");
  if (input.yes === false) {
    await run("DELETE FROM friends WHERE a = ? AND b = ?", [a, b]);
    return { state: "declined" };
  }
  await run(`UPDATE friends SET accepted_at = ?, ${a === me ? "a_name" : "b_name"} = COALESCE(?, ${a === me ? "a_name" : "b_name"}) WHERE a = ? AND b = ?`, [now(), cleanName(input.name), a, b]);
  await logEvent("friend", null, me, { to: input.other, state: "accepted", name: cleanName(input.name) });
  return { state: "friends" };
}
export async function unfriend(visitor: string, other: string) {
  const [a, b] = pair(await claim(visitor), other);
  await run("DELETE FROM friends WHERE a = ? AND b = ?", [a, b]);
  return { state: "none" };
}
export async function friendsOf(visitor: string) {
  const me = await claim(visitor);
  const rows = await q<{ a: string; b: string; a_name: string | null; b_name: string | null; asked_by: string; accepted_at: string | null }>(
    "SELECT a, b, a_name, b_name, asked_by, accepted_at FROM friends WHERE a = ? OR b = ?",
    [me, me],
  );
  return rows.map((r) => {
    const other = r.a === me ? r.b : r.a;
    return { id: other, name: (r.a === me ? r.b_name : r.a_name) ?? "A visitor", state: r.accepted_at ? "friends" : r.asked_by === me ? "asked" : "incoming" };
  });
}

/* ---------- messages: paper planes between visitors ---------- */

export async function sendMessage(input: { visitor: unknown; name: unknown; to: unknown; text: unknown }) {
  const me = await claim(visitorOf(input.visitor));
  if (!isShort(input.to) || input.to === me) throw new SocialError("Pick someone to write to.");
  const t = text(input.text, 300, "message");
  const [a, b] = pair(me, input.to);
  const f = await q1("SELECT 1 FROM friends WHERE a = ? AND b = ? AND accepted_at IS NOT NULL", [a, b]);
  // strangers can send one short hello; friends can write freely
  if (!f) {
    if (t.length > 140) throw new SocialError("Until you're friends, keep it to one short hello.");
    const sent = await q1("SELECT 1 FROM messages WHERE from_v = ? AND to_v = ? AND created_at > ?", [me, input.to, new Date(Date.now() - 864e5).toISOString()]);
    if (sent) throw new SocialError("You've said hello today. Once they're your friend you can write more.");
  }
  if (await tooSoon("dm", me, 2000)) throw new SocialError("Slow down a little.");
  const id = uid("msg_");
  await run("INSERT INTO messages (id, from_v, to_v, from_name, text, created_at) VALUES (?, ?, ?, ?, ?, ?)", [id, me, input.to, cleanName(input.name), t, now()]);
  await logEvent("dm", null, me, { to: input.to, name: cleanName(input.name) });
  return { id };
}
export async function mailbox(visitor: string) {
  const me = await claim(visitor);
  const rows = await q<{ id: string; from_v: string; to_v: string; from_name: string | null; text: string; created_at: string; read_at: string | null }>(
    "SELECT id, from_v, to_v, from_name, text, created_at, read_at FROM messages WHERE to_v = ? OR from_v = ? ORDER BY created_at DESC LIMIT 60",
    [me, me],
  );
  return rows.map((r) => ({ id: r.id, from: r.from_v, to: r.to_v, fromName: r.from_name, text: r.text, at: r.created_at, mine: r.from_v === me, unread: r.to_v === me && !r.read_at }));
}
export async function readMail(visitor: string, from: string) {
  await run("UPDATE messages SET read_at = ? WHERE to_v = ? AND from_v = ? AND read_at IS NULL", [now(), await claim(visitor), from]);
  return { read: true };
}

/* ---------- collaborators ---------- */

export async function createInvite(userId: string) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ?", [userId]);
  if (!room) throw new SocialError("Open your room first, then invite a collaborator.");
  const n = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM collaborators WHERE room_id = ?", [room.id]);
  if (Number(n?.n ?? 0) >= 3) throw new SocialError("An island can have three collaborators.");
  const token = crypto.randomBytes(12).toString("base64url");
  await run("DELETE FROM invites WHERE room_id = ? AND used_by IS NULL", [room.id]);
  await run("INSERT INTO invites (token, room_id, created_by, created_at) VALUES (?, ?, ?, ?)", [token, room.id, userId, now()]);
  return { token };
}
export async function inviteInfo(token: string) {
  return q1<{ room_id: string; slug: string; used_by: string | null; created_at: string; owner: string }>(
    "SELECT i.room_id, r.slug, i.used_by, i.created_at, COALESCE(u.display_name, u.username) AS owner FROM invites i JOIN rooms r ON r.id = i.room_id JOIN users u ON u.id = i.created_by WHERE i.token = ?",
    [token],
  );
}
export async function acceptInvite(userId: string, token: string) {
  const i = await inviteInfo(token);
  if (!i || i.used_by || Date.parse(i.created_at) < Date.now() - 7 * 864e5) throw new SocialError("This invite has been used or has expired. Ask for a new one.");
  if (await q1("SELECT 1 FROM rooms WHERE owner_id = ?", [userId])) throw new SocialError("You already have a room of your own, so you can't join another as a collaborator.");
  if (await q1("SELECT 1 FROM rooms WHERE id = ? AND owner_id = ?", [i.room_id, userId])) throw new SocialError("That's your own island.");
  await run("INSERT OR IGNORE INTO collaborators (room_id, user_id, created_at) VALUES (?, ?, ?)", [i.room_id, userId, now()]);
  await run("UPDATE invites SET used_by = ?, used_at = ? WHERE token = ?", [userId, now(), token]);
  return { slug: i.slug };
}
export async function collaboratorsOf(userId: string) {
  const room = await roomForOwner(userId);
  if (!room) return { owner: false, list: [] as { id: string; name: string }[] };
  const owner = Boolean(await q1("SELECT 1 FROM rooms WHERE id = ? AND owner_id = ?", [room.id, userId]));
  const list = await q<{ id: string; name: string }>(
    "SELECT u.id, COALESCE(u.display_name, u.username) AS name FROM collaborators c JOIN users u ON u.id = c.user_id WHERE c.room_id = ? ORDER BY c.created_at",
    [room.id],
  );
  const ownerName = await q1<{ name: string }>("SELECT COALESCE(u.display_name, u.username) AS name FROM rooms r JOIN users u ON u.id = r.owner_id WHERE r.id = ?", [room.id]);
  return { owner, ownerName: ownerName?.name ?? null, list };
}
export async function removeCollaborator(userId: string, who: string) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ?", [userId]);
  if (room) await run("DELETE FROM collaborators WHERE room_id = ? AND user_id = ?", [room.id, who]);
  else if (who === userId) await run("DELETE FROM collaborators WHERE user_id = ?", [userId]); // a collaborator can leave
  return collaboratorsOf(userId);
}

/* ---------- crews ---------- */

const CREW_COLORS = ["#7FD1B9", "#B8A6F0", "#F7A6B8", "#8FB8F7", "#F2C94C", "#F29E6B"];

export async function createCrew(userId: string, nameIn: unknown) {
  const roomId = await myIsland(userId);
  const name = noLinks(text(nameIn, 30, "crew name", 3), "crew name");
  if (await q1("SELECT 1 FROM crew_members WHERE room_id = ?", [roomId])) throw new SocialError("Your island is already in a crew. Leave it first.");
  const id = uid("crew_");
  const code = crypto.randomBytes(4).toString("hex").toUpperCase();
  const color = CREW_COLORS[Math.floor(Math.random() * CREW_COLORS.length)];
  await run("INSERT INTO crews (id, name, color, code, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)", [id, name, color, code, userId, now()]);
  await run("INSERT INTO crew_members (crew_id, room_id, created_at) VALUES (?, ?, ?)", [id, roomId, now()]);
  return myCrew(userId);
}
export async function joinCrew(userId: string, codeIn: unknown) {
  const roomId = await myIsland(userId);
  const code = String(codeIn ?? "").trim().toUpperCase();
  const c = await q1<{ id: string }>("SELECT id FROM crews WHERE code = ?", [code]);
  if (!c) throw new SocialError("No crew has that code. Check it with whoever sent it.");
  if (await q1("SELECT 1 FROM crew_members WHERE room_id = ?", [roomId])) throw new SocialError("Your island is already in a crew. Leave it first.");
  const n = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = ?", [c.id]);
  if (Number(n?.n ?? 0) >= 8) throw new SocialError("That crew is full (eight islands).");
  await run("INSERT INTO crew_members (crew_id, room_id, created_at) VALUES (?, ?, ?)", [c.id, roomId, now()]);
  await logEvent("crew", roomId, null, { crew: c.id });
  return myCrew(userId);
}
export async function leaveCrew(userId: string) {
  const roomId = await myIsland(userId);
  const m = await q1<{ crew_id: string }>("SELECT crew_id FROM crew_members WHERE room_id = ?", [roomId]);
  if (m) {
    await run("DELETE FROM crew_members WHERE room_id = ?", [roomId]);
    const left = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = ?", [m.crew_id]);
    if (!Number(left?.n ?? 0)) {
      await run("DELETE FROM crew_notes WHERE crew_id = ?", [m.crew_id]);
      await run("DELETE FROM crews WHERE id = ?", [m.crew_id]);
    }
    await logEvent("crew", roomId, null, { crew: m.crew_id });
  }
  return myCrew(userId);
}
export async function myCrew(userId: string) {
  const r = await roomForOwner(userId);
  if (!r || r.gx == null) return null;
  const c = await q1<{ id: string; name: string; color: string; code: string }>("SELECT c.id, c.name, c.color, c.code FROM crew_members m JOIN crews c ON c.id = m.crew_id WHERE m.room_id = ?", [r.id]);
  if (!c) return { roomId: r.id, crew: null };
  const members = await q<{ room_id: string; name: string }>(
    "SELECT m.room_id, json_extract(v.profile, '$.name') AS name FROM crew_members m JOIN rooms ro ON ro.id = m.room_id LEFT JOIN room_versions v ON v.id = ro.approved_version_id WHERE m.crew_id = ? ORDER BY m.created_at",
    [c.id],
  );
  const notes = await q<{ id: string; room_id: string; author: string; text: string; created_at: string }>(
    "SELECT id, room_id, author, text, created_at FROM crew_notes WHERE crew_id = ? ORDER BY created_at DESC LIMIT 30",
    [c.id],
  );
  return { roomId: r.id, crew: { ...c, members: members.map((m) => ({ roomId: m.room_id, name: m.name })), notes } };
}
export async function postCrewNote(userId: string, textIn: unknown, author: string) {
  const roomId = await myIsland(userId);
  const m = await q1<{ crew_id: string }>("SELECT crew_id FROM crew_members WHERE room_id = ?", [roomId]);
  if (!m) throw new SocialError("Join a crew first.");
  await run("INSERT INTO crew_notes (id, crew_id, room_id, author, text, created_at) VALUES (?, ?, ?, ?, ?, ?)", [uid("cn_"), m.crew_id, roomId, author, text(textIn, 300, "note"), now()]);
  return myCrew(userId);
}
/** every crew's islands and colour, for the map; names stay private to members */
export async function crewLinks() {
  const rows = await q<{ crew_id: string; color: string; room_id: string }>("SELECT m.crew_id, c.color, m.room_id FROM crew_members m JOIN crews c ON c.id = m.crew_id ORDER BY m.crew_id, m.created_at");
  const out = new Map<string, { color: string; rooms: string[] }>();
  for (const r of rows) {
    const c = out.get(r.crew_id) ?? { color: r.color, rooms: [] };
    c.rooms.push(r.room_id);
    out.set(r.crew_id, c);
  }
  return [...out.values()].filter((c) => c.rooms.length > 1);
}

/* ---------- island of the week ---------- */

export async function recordVisit(roomId: string, visitor: string) {
  if (!visitor) return;
  await run("INSERT OR IGNORE INTO room_visits (room_id, day, visitor) VALUES (?, ?, ?)", [roomId, new Date().toISOString().slice(0, 10), visitor.slice(0, 64)]);
}
export async function islandOfWeek() {
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const r = await q1<{ room_id: string; n: number }>(
    "SELECT v.room_id, COUNT(DISTINCT v.visitor) AS n FROM room_visits v JOIN rooms r ON r.id = v.room_id WHERE r.gx IS NOT NULL AND v.day >= ? GROUP BY v.room_id ORDER BY n DESC, MIN(v.day) LIMIT 1",
    [since],
  );
  return r && Number(r.n) >= 3 ? { roomId: r.room_id, visitors: Number(r.n) } : null;
}

/* ---------- ghost footprints: where people walked today ---------- */

export async function step(visitor: string, x: unknown, z: unknown) {
  if (typeof x !== "number" || typeof z !== "number" || !Number.isFinite(x) || !Number.isFinite(z)) return;
  const v = short(visitor);
  const last = await q1<{ x: number; z: number; created_at: string }>("SELECT x, z, created_at FROM ghost_steps WHERE visitor = ? ORDER BY id DESC LIMIT 1", [v]);
  if (last && Math.hypot(last.x - x, last.z - z) < 1.6) return;
  await run("INSERT INTO ghost_steps (visitor, x, z, created_at) VALUES (?, ?, ?, ?)", [v, Math.round(x * 10) / 10, Math.round(z * 10) / 10, now()]);
  if (Math.random() < 0.02) await run("DELETE FROM ghost_steps WHERE created_at < ?", [new Date(Date.now() - 864e5).toISOString()]);
}
export async function ghostSteps() {
  const rows = await q<{ visitor: string; x: number; z: number }>(
    "SELECT visitor, x, z FROM ghost_steps WHERE created_at > ? ORDER BY id DESC LIMIT 1500",
    [new Date(Date.now() - 864e5).toISOString()],
  );
  return rows.reverse().map((r) => [Number(r.x), Number(r.z), parseInt(r.visitor.slice(0, 2), 16) || 0] as [number, number, number]);
}

/* ---------- the night market and owners' moods ---------- */

export type Stall = { offer: string; url: string | null; until: string };
export const MOODS = { focus: "Heads down, building", open: "Open to chat", away: "Away for now" } as const;
export type Mood = keyof typeof MOODS;

export async function setStall(userId: string, input: { offer: unknown; url?: unknown; days?: unknown } | null) {
  const roomId = await myIsland(userId);
  if (!input) {
    await run("UPDATE rooms SET stall = NULL WHERE id = ?", [roomId]);
    return { stall: null };
  }
  const offer = noLinks(text(input.offer, 60, "offer", 4), "offer");
  let url: string | null = null;
  if (typeof input.url === "string" && input.url.trim()) {
    try {
      const u = new URL(input.url.trim());
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
      url = u.toString().slice(0, 300);
    } catch {
      throw new SocialError("The link must start with https://");
    }
  }
  const days = Math.min(14, Math.max(1, Math.round(Number(input.days) || 3)));
  const stall: Stall = { offer, url, until: new Date(Date.now() + days * 864e5).toISOString() };
  await run("UPDATE rooms SET stall = ? WHERE id = ?", [JSON.stringify(stall), roomId]);
  await logEvent("stall", roomId, null, {});
  return { stall };
}
export async function setMood(userId: string, mood: unknown) {
  const roomId = await myIsland(userId);
  const m = typeof mood === "string" && mood in MOODS ? (mood as Mood) : null;
  await run("UPDATE rooms SET mood = ?, mood_at = ? WHERE id = ?", [m, m ? now() : null, roomId]);
  await logEvent("mood", roomId, null, { mood: m });
  return { mood: m };
}
export async function ownerExtras(userId: string) {
  const r = await roomForOwner(userId);
  if (!r) return { stall: null, mood: null };
  const x = await q1<{ stall: string | null; mood: string | null; mood_at: string | null }>("SELECT stall, mood, mood_at FROM rooms WHERE id = ?", [r.id]);
  const stall = x?.stall ? (JSON.parse(x.stall) as Stall) : null;
  return {
    stall: stall && Date.parse(stall.until) > Date.now() ? stall : null,
    mood: x?.mood && x.mood_at && Date.parse(x.mood_at) > Date.now() - 12 * 3600_000 ? (x.mood as Mood) : null,
    followers: await followerCount(r.id),
    meetups: await meetups({ roomId: r.id }),
    poll: await pollFor(r.id),
  };
}

/** the owner's order for their featured work (by title); only titles in the approved profile count */
export async function setFeaturedOrder(userId: string, titles: unknown) {
  const r = await roomForOwner(userId);
  if (!r) throw new SocialError("Open your room first.");
  const v = await q1<{ profile: string }>("SELECT v.profile FROM rooms ro JOIN room_versions v ON v.id = ro.approved_version_id WHERE ro.id = ?", [r.id]);
  const have = ((v ? JSON.parse(v.profile).featured : null) ?? []).map((f: { title: string }) => f.title) as string[];
  const order = (Array.isArray(titles) ? titles : []).map(String).filter((t) => have.includes(t));
  await run("UPDATE rooms SET featured_order = ? WHERE id = ?", [order.length ? JSON.stringify([...new Set(order)]) : null, r.id]);
  return { order };
}
export async function featuredOrder(userId: string) {
  const r = await roomForOwner(userId);
  if (!r) return { titles: [] as string[] };
  const x = await q1<{ featured_order: string | null; profile: string | null }>(
    "SELECT ro.featured_order, v.profile FROM rooms ro LEFT JOIN room_versions v ON v.id = ro.approved_version_id WHERE ro.id = ?",
    [r.id],
  );
  const have = ((x?.profile ? JSON.parse(x.profile).featured : null) ?? []).map((f: { title: string }) => f.title) as string[];
  const order = x?.featured_order ? (JSON.parse(x.featured_order) as string[]) : [];
  const rank = (t: string) => (order.includes(t) ? order.indexOf(t) : 99);
  return { titles: [...have].sort((a, b) => rank(a) - rank(b)) };
}

/** everything social the map draws, in one request */
export async function worldSocial() {
  const rooms = await q<{ id: string; stall: string | null; mood: string | null; mood_at: string | null }>("SELECT id, stall, mood, mood_at FROM rooms WHERE gx IS NOT NULL");
  const stalls: Record<string, Stall> = {};
  const moods: Record<string, Mood> = {};
  for (const r of rooms) {
    const s = r.stall ? (JSON.parse(r.stall) as Stall) : null;
    if (s && Date.parse(s.until) > Date.now()) stalls[r.id] = s;
    if (r.mood && r.mood_at && Date.parse(r.mood_at) > Date.now() - 12 * 3600_000) moods[r.id] = r.mood as Mood;
  }
  return { stalls, moods, polls: await openPolls(), meetups: await meetups(), crews: await crewLinks(), star: await islandOfWeek() };
}

/** runs a route's work and turns errors people can fix into JSON */
export async function respond(fn: () => Promise<unknown>) {
  try {
    return Response.json(await fn());
  } catch (e) {
    if (e instanceof AgentError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
