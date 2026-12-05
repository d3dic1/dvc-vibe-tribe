import "server-only";
import { q, q1, run, now, uid, logEvent } from "./db";
import type { Profile, RoomSpec } from "./spec";
import { PROP_CATALOG } from "./spec";
import { AgentError } from "./agent";

/**
 * The parts of the world that make people come back: island diaries, the owner's spoken intro,
 * owners' lanterns and the bell, coins for rooms and the Tribe Center jar, and matchmaker bridges.
 */

/** errors the person can fix; session routes show them as they are */
export class AliveError extends AgentError {}

const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 24) || null : null);
const short = (v: string) => v.slice(0, 8);

async function onMap(roomId: string) {
  return Boolean(await q1("SELECT 1 FROM rooms WHERE id = ? AND gx IS NOT NULL", [roomId]));
}

/* ------------------------------------------------------------------ */
/* Island diaries: every approved change, told as a page in a book      */
/* ------------------------------------------------------------------ */

const NUM = ["no", "a", "two", "three", "four", "five", "six"];
function list(words: string[]) {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
function kinds(props: RoomSpec["props"]) {
  const m = new Map<string, number>();
  for (const p of props) m.set(p.kind, (m.get(p.kind) ?? 0) + 1);
  return m;
}
function propWords(m: Map<string, number>) {
  return [...m].map(([k, n]) => {
    const name = PROP_CATALOG[k as keyof typeof PROP_CATALOG]?.about.split(/[.;,]/)[0].toLowerCase() ?? k;
    const noun = name.replace(/^(a |an |the )/, "");
    return n === 1 ? `${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}` : `${NUM[n] ?? n} × ${noun}`;
  });
}

export type DiaryEntry = { at: string; lines: string[]; kind: "opened" | "changed" | "launch" };

export async function diaryFor(roomId: string): Promise<DiaryEntry[]> {
  const vs = await q<{ spec: string | null; profile: string; has_image: number; reviewed_at: string }>(
    "SELECT spec, profile, (image IS NOT NULL) AS has_image, reviewed_at FROM room_versions WHERE room_id = ? AND status IN ('approved', 'superseded') AND reviewed_at IS NOT NULL ORDER BY reviewed_at",
    [roomId],
  );
  const out: DiaryEntry[] = [];
  let prev: { spec: RoomSpec | null; profile: Profile; img: boolean } | null = null;
  for (const v of vs) {
    const spec = v.spec ? (JSON.parse(v.spec) as RoomSpec) : null;
    const profile = JSON.parse(v.profile) as Profile;
    const img = Boolean(Number(v.has_image));
    const lines: string[] = [];
    if (!prev) {
      lines.push(`${profile.name} opened on the map.`);
      if (img) lines.push("It arrived as a hand-drawn paper diorama.");
      else if (spec?.props.length) lines.push(`Inside: ${list(propWords(kinds(spec.props)).slice(0, 5))}.`);
      if (spec?.sign) lines.push(`The sign reads “${spec.sign.text}”.`);
      out.push({ at: v.reviewed_at, lines, kind: "opened" });
    } else {
      if (img && !prev.img) lines.push("Repainted as a paper diorama.");
      if (spec && prev.spec) {
        const a = kinds(prev.spec.props);
        const b = kinds(spec.props);
        const added = new Map([...b].filter(([k, n]) => n > (a.get(k) ?? 0)).map(([k, n]) => [k, n - (a.get(k) ?? 0)]));
        const gone = new Map([...a].filter(([k, n]) => n > (b.get(k) ?? 0)).map(([k, n]) => [k, n - (b.get(k) ?? 0)]));
        if (added.size) lines.push(`Moved in: ${list(propWords(added).slice(0, 5))}.`);
        if (gone.size) lines.push(`Moved out: ${list(propWords(gone).slice(0, 4))}.`);
        if (spec.sign?.text !== prev.spec.sign?.text) lines.push(spec.sign ? `The sign now reads “${spec.sign.text}”.` : "The sign came down.");
        if (spec.accent !== prev.spec.accent) lines.push("A new brand colour went up.");
        if (spec.floor.pattern !== prev.spec.floor.pattern) lines.push(`New floor: ${spec.floor.pattern}.`);
        if (spec.walls.back !== prev.spec.walls.back || Boolean(spec.walls.window) !== Boolean(prev.spec.walls.window)) lines.push("The walls were rebuilt.");
      }
      const p0 = prev.profile;
      if (profile.tagline !== p0.tagline) lines.push(`New tagline: “${profile.tagline}”`);
      if (profile.stat && (profile.stat.value !== p0.stat?.value || profile.stat.asOf !== p0.stat?.asOf))
        lines.push(`${profile.stat.value} ${profile.stat.label}, as of ${profile.stat.asOf}.`);
      const titles = new Set((p0.featured ?? []).map((f) => f.title));
      for (const f of profile.featured ?? []) if (!titles.has(f.title)) lines.push(`New work pinned: ${f.title}.`);
      if (profile.price && profile.price !== p0.price) lines.push(`Price: ${profile.price}.`);
      if (profile.card && JSON.stringify(profile.card) !== JSON.stringify(p0.card)) lines.push("A new trading card was printed.");
      if (!lines.length) lines.push("A small touch-up.");
      out.push({ at: v.reviewed_at, lines, kind: "changed" });
    }
    prev = { spec, profile, img };
  }
  const ups = await q<{ text: string; at: string }>(
    "SELECT text, COALESCE(at, created_at) AS at FROM updates WHERE room_id = ? AND COALESCE(at, created_at) <= ? ORDER BY at",
    [roomId, now()],
  );
  for (const u of ups) out.push({ at: u.at, lines: [`Launched: ${u.text}`], kind: "launch" });
  return out.sort((x, y) => x.at.localeCompare(y.at));
}

/* ------------------------------------------------------------------ */
/* The owner's spoken intro                                              */
/* ------------------------------------------------------------------ */

const AUDIO = ["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav", "audio/aac"];

export async function saveIntro(ownerId: string, file: File) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ?", [ownerId]);
  if (!room) throw new AliveError("Build your room first, then record its intro.");
  const mime = (file.type || "").split(";")[0];
  if (!AUDIO.includes(mime)) throw new AliveError("Send a recording as WebM, Ogg, MP3, M4A or WAV.");
  if (file.size < 2000) throw new AliveError("That recording is empty. Try again.");
  if (file.size > 1_500_000) throw new AliveError("Keep it under 30 seconds (1.5 MB).");
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  // one waiting at a time: a new recording replaces the one in review
  await run("DELETE FROM intros WHERE room_id = ? AND status = 'pending'", [room.id]);
  const id = uid("intro_");
  await run("INSERT INTO intros (id, room_id, owner_id, mime, data, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)", [id, room.id, ownerId, mime, data, now()]);
  return { id, status: "pending", message: "Sent for review. Once an admin approves it, your mainframe says it to everyone who walks up." };
}

export async function introStatus(ownerId: string) {
  return q<{ id: string; status: string; note: string | null; created_at: string }>(
    "SELECT i.id, i.status, i.note, i.created_at FROM intros i JOIN rooms r ON r.id = i.room_id WHERE r.owner_id = ? ORDER BY i.created_at DESC LIMIT 3",
    [ownerId],
  );
}

export async function introAudio(opts: { roomId?: string; id?: string }) {
  const r = opts.id
    ? await q1<{ mime: string; data: string; status: string; owner_id: string }>("SELECT mime, data, status, owner_id FROM intros WHERE id = ?", [opts.id])
    : await q1<{ mime: string; data: string; status: string; owner_id: string }>(
        "SELECT mime, data, status, owner_id FROM intros WHERE room_id = ? AND status = 'approved' ORDER BY reviewed_at DESC LIMIT 1",
        [opts.roomId ?? ""],
      );
  return r ? { ...r, bytes: Buffer.from(r.data, "base64") } : null;
}

export async function pendingIntros() {
  return q<{ id: string; created_at: string; name: string; slug: string; owner: string }>(
    `SELECT i.id, i.created_at, r.slug, u.username AS owner, json_extract(v.profile, '$.name') AS name
     FROM intros i JOIN rooms r ON r.id = i.room_id JOIN users u ON u.id = i.owner_id
     LEFT JOIN room_versions v ON v.id = r.approved_version_id
     WHERE i.status = 'pending' ORDER BY i.created_at`,
  );
}

export async function reviewIntro(id: string, approve: boolean, note: string | null) {
  const i = await q1<{ room_id: string }>("SELECT room_id FROM intros WHERE id = ? AND status = 'pending'", [id]);
  if (!i) throw new AliveError("That intro is no longer waiting.");
  if (approve) await run("UPDATE intros SET status = 'superseded' WHERE room_id = ? AND status = 'approved'", [i.room_id]);
  await run("UPDATE intros SET status = ?, note = ?, reviewed_at = ? WHERE id = ?", [approve ? "approved" : "rejected", note?.slice(0, 200) || null, now(), id]);
  return { message: approve ? "Approved. The mainframe plays it now." : "Sent back with your note." };
}

export async function roomsWithIntro() {
  return new Set((await q<{ room_id: string }>("SELECT DISTINCT room_id FROM intros WHERE status = 'approved'")).map((r) => r.room_id));
}

/* ------------------------------------------------------------------ */
/* Owners' lanterns, the bell and waving back                           */
/* ------------------------------------------------------------------ */

const ONLINE_MS = 90_000;

export async function ownerSeen(userId: string) {
  await run("UPDATE users SET last_seen = ? WHERE id = ?", [now(), userId]);
}

/** rooms whose owner is on Vibe Tribe right now */
export async function ownersOnline() {
  const rows = await q<{ id: string }>(
    "SELECT r.id FROM rooms r JOIN users u ON u.id = r.owner_id WHERE r.gx IS NOT NULL AND u.last_seen > ?",
    [new Date(Date.now() - ONLINE_MS).toISOString()],
  );
  return rows.map((r) => r.id);
}

export async function ringBell(input: { roomId: unknown; visitor: unknown; name: unknown }) {
  const roomId = String(input.roomId ?? "");
  const visitor = String(input.visitor ?? "").slice(0, 64);
  if (!visitor) throw new AliveError("Missing visitor.");
  if (!(await ownersOnline()).includes(roomId)) throw new AliveError("The owner just stepped out. Leave a note in their guestbook instead.");
  const recent = await q1("SELECT 1 FROM events WHERE kind = 'bell' AND room_id = ? AND actor = ? AND created_at > ?", [roomId, short(visitor), new Date(Date.now() - 60_000).toISOString()]);
  if (recent) throw new AliveError("You rang a moment ago. Give them a minute to wave back.");
  await logEvent("bell", roomId, short(visitor), { name: cleanName(input.name) });
  return { rang: true };
}

export async function waveBack(ownerId: string, to: string) {
  const room = await q1<{ id: string; display_name: string | null; username: string }>(
    "SELECT r.id, u.display_name, u.username FROM rooms r JOIN users u ON u.id = r.owner_id WHERE r.owner_id = ?",
    [ownerId],
  );
  if (!room) throw new AliveError("You don't have a room yet.");
  if (!/^[0-9a-f-]{8}$/i.test(to)) throw new AliveError("That visitor has left.");
  await logEvent("wave", room.id, null, { to, name: (room.display_name || room.username).split(" ")[0] });
  return { waved: true };
}

/* ------------------------------------------------------------------ */
/* Coins: earned by exploring, given to rooms and the jar               */
/* ------------------------------------------------------------------ */

export const EARN = { stamp: 5, card: 10, question: 3, day: 5 } as const;
/** what the Tribe Center jar unlocks for everyone, in order */
export const JAR_GOALS = [
  { at: 100, unlock: "lanterns", label: "Sky lanterns over the map every evening" },
  { at: 400, unlock: "balloons", label: "Hot air balloons drifting between the islands" },
] as const;

export async function earn(visitor: string, reason: keyof typeof EARN, ref: string) {
  if (!visitor) return 0;
  const r = await run("INSERT OR IGNORE INTO coin_earn (visitor, reason, ref, amount, created_at) VALUES (?, ?, ?, ?, ?)", [visitor.slice(0, 64), reason, ref.slice(0, 64), EARN[reason], now()]);
  return Number(r.rowsAffected) ? EARN[reason] : 0;
}

export async function balance(visitor: string) {
  const e = await q1<{ n: number }>("SELECT COALESCE(SUM(amount), 0) AS n FROM coin_earn WHERE visitor = ?", [visitor]);
  const d = await q1<{ n: number }>("SELECT COALESCE(SUM(amount), 0) AS n FROM donations WHERE visitor = ?", [visitor]);
  return Number(e?.n ?? 0) - Number(d?.n ?? 0);
}

export async function wallet(visitor: string) {
  const v = visitor.slice(0, 64);
  // a coin purse that fills a little each day you come back
  const daily = await earn(v, "day", new Date().toISOString().slice(0, 10));
  const history = await q<{ room_id: string | null; amount: number; note: string | null; created_at: string; thanked_at: string | null }>(
    "SELECT room_id, amount, note, created_at, thanked_at FROM donations WHERE visitor = ? ORDER BY created_at DESC LIMIT 30",
    [v],
  );
  const earned = await q<{ reason: string; n: number; total: number }>("SELECT reason, COUNT(*) AS n, SUM(amount) AS total FROM coin_earn WHERE visitor = ? GROUP BY reason", [v]);
  return { balance: await balance(v), daily, history: history.map((h) => ({ ...h, amount: Number(h.amount) })), earned: earned.map((e) => ({ reason: e.reason, n: Number(e.n), total: Number(e.total) })) };
}

export async function claimStamp(visitor: string, roomId: string) {
  if (!(await onMap(roomId))) return 0;
  return earn(visitor, "stamp", roomId);
}

export async function give(input: { visitor: unknown; name: unknown; roomId: unknown; amount: unknown; note: unknown }) {
  const visitor = String(input.visitor ?? "").slice(0, 64);
  if (!visitor) throw new AliveError("Missing visitor.");
  const amount = Math.floor(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 1 || amount > 100) throw new AliveError("Give between 1 and 100 coins.");
  const roomId = input.roomId ? String(input.roomId) : null;
  if (roomId && !(await onMap(roomId))) throw new AliveError("That room is not on the map.");
  const have = await balance(visitor);
  if (amount > have) throw new AliveError(have ? `You have ${have} coins. Explore more islands to earn more.` : "You have no coins yet. Stamp islands, collect cards and ask questions to earn some.");
  const note = typeof input.note === "string" ? input.note.replace(/\s+/g, " ").trim().slice(0, 80) || null : null;
  if (note && /https?:\/\//i.test(note)) throw new AliveError("Leave links out of notes.");
  const name = cleanName(input.name);
  const before = roomId ? 0 : await jarTotal();
  await run("INSERT INTO donations (id, room_id, visitor, name, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [uid("don_"), roomId, visitor, name, amount, note, now()]);
  if (roomId) await logEvent("coins", roomId, short(visitor), { amount, name });
  else {
    const total = before + amount;
    const unlocked = JAR_GOALS.find((g) => before < g.at && total >= g.at);
    await logEvent("jar", null, short(visitor), { amount, total, name, unlocked: unlocked?.unlock ?? null });
  }
  return { balance: have - amount, jar: roomId ? undefined : await jarState() };
}

export async function supporters(roomId: string) {
  const top = await q<{ name: string | null; total: number }>(
    "SELECT name, SUM(amount) AS total FROM donations WHERE room_id = ? GROUP BY visitor ORDER BY total DESC LIMIT 8",
    [roomId],
  );
  const notes = await q<{ name: string | null; amount: number; note: string; created_at: string; thanked_at: string | null }>(
    "SELECT name, amount, note, created_at, thanked_at FROM donations WHERE room_id = ? AND note IS NOT NULL ORDER BY created_at DESC LIMIT 8",
    [roomId],
  );
  const t = await q1<{ n: number; c: number }>("SELECT COALESCE(SUM(amount), 0) AS n, COUNT(DISTINCT visitor) AS c FROM donations WHERE room_id = ?", [roomId]);
  return { total: Number(t?.n ?? 0), people: Number(t?.c ?? 0), top: top.map((x) => ({ ...x, total: Number(x.total) })), notes: notes.map((x) => ({ ...x, amount: Number(x.amount) })) };
}

/** the owner's side: who gave, and a thank-you that reaches them */
export async function ownerSupporters(ownerId: string) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ?", [ownerId]);
  if (!room) return { total: 0, list: [] };
  const list = await q<{ id: string; name: string | null; amount: number; note: string | null; created_at: string; thanked_at: string | null }>(
    "SELECT id, name, amount, note, created_at, thanked_at FROM donations WHERE room_id = ? ORDER BY created_at DESC LIMIT 40",
    [room.id],
  );
  return { total: list.reduce((n, x) => n + Number(x.amount), 0), list: list.map((x) => ({ ...x, amount: Number(x.amount) })) };
}

export async function thank(ownerId: string, donationId: string) {
  const d = await q1<{ visitor: string; room_id: string; thanked_at: string | null }>(
    "SELECT d.visitor, d.room_id, d.thanked_at FROM donations d JOIN rooms r ON r.id = d.room_id WHERE d.id = ? AND r.owner_id = ?",
    [donationId, ownerId],
  );
  if (!d) throw new AliveError("That gift was not found on your island.");
  if (!d.thanked_at) {
    await run("UPDATE donations SET thanked_at = ? WHERE id = ?", [now(), donationId]);
    await logEvent("thanks", d.room_id, null, { to: short(d.visitor) });
  }
  return { thanked: true };
}

export async function jarTotal() {
  const r = await q1<{ n: number }>("SELECT COALESCE(SUM(amount), 0) AS n FROM donations WHERE room_id IS NULL");
  return Number(r?.n ?? 0);
}

export async function jarState() {
  const total = await jarTotal();
  const next = JAR_GOALS.find((g) => total < g.at) ?? null;
  const recent = await q<{ name: string | null; amount: number }>("SELECT name, amount FROM donations WHERE room_id IS NULL ORDER BY created_at DESC LIMIT 5");
  return {
    total,
    goals: JAR_GOALS.map((g) => ({ ...g, done: total >= g.at })),
    next,
    unlocked: JAR_GOALS.filter((g) => total >= g.at).map((g) => g.unlock),
    recent: recent.map((r) => ({ ...r, amount: Number(r.amount) })),
  };
}

/* ------------------------------------------------------------------ */
/* Matchmaker bridges                                                    */
/* ------------------------------------------------------------------ */

/** what two businesses might have in common, and how to say it */
const TOPICS: { words: string[]; say: string }[] = [
  { words: ["wordpress", "website", "websites", "portfolio", "web design", "sites", "landing"], say: "both make websites for other people" },
  { words: ["deploy", "hosting", "web app", "developer", "devops"], say: "one builds web apps, the other ships them" },
  { words: [" ai", "ai ", "agent", "llm", "gpt", "claude", "receptionist"], say: "both build with AI" },
  { words: ["live", "stream", "youtube", "video", "channel"], say: "both build in public on camera" },
  { words: ["focus", "pomodoro", "productivity", "habit", "fitness", "workout", "nutrition", "health"], say: "both help people build better habits" },
  { words: ["community", "club", "buildathon", "members", "creator"], say: "both gather a crowd of builders" },
  { words: ["story", "stories", "history", "myth", "audio", "podcast", "learn"], say: "both tell stories people come back for" },
  { words: ["booking", "bookings", "freelance", "client", "business phone", "telephony", "small business"], say: "both help small businesses win clients" },
];

function topicsOf(p: Profile) {
  const t = ` ${[p.category, p.tagline, p.audience, p.problem, ...(p.skills ?? [])].filter(Boolean).join(" ").toLowerCase()} `;
  return TOPICS.filter((x) => x.words.some((w) => t.includes(w)));
}

export type BridgeView = { a: string; b: string; reason: string; confirmed: boolean; aOk: boolean; bOk: boolean };

/** each island's best matches, plus what owners have said about them */
export async function bridges(): Promise<BridgeView[]> {
  const rows = await q<{ id: string; profile: string }>(
    "SELECT r.id, v.profile FROM rooms r JOIN room_versions v ON v.id = r.approved_version_id WHERE r.gx IS NOT NULL ORDER BY r.approved_at, r.id",
  );
  const rooms = rows.map((r) => ({ id: r.id, topics: topicsOf(JSON.parse(r.profile) as Profile) }));
  const pairs = new Map<string, { a: string; b: string; reason: string; score: number }>();
  for (const x of rooms) {
    const ranked = rooms
      .filter((y) => y.id !== x.id)
      .map((y) => ({ y, shared: x.topics.filter((t) => y.topics.includes(t)) }))
      .filter((m) => m.shared.length)
      .sort((m, n) => n.shared.length - m.shared.length);
    for (const m of ranked.slice(0, 2)) {
      const [a, b] = x.id < m.y.id ? [x.id, m.y.id] : [m.y.id, x.id];
      const k = `${a}|${b}`;
      if (!pairs.has(k)) pairs.set(k, { a, b, reason: m.shared[0].say, score: m.shared.length });
    }
  }
  const said = new Map((await q<{ a: string; b: string; a_ok: number; b_ok: number; confirmed_at: string | null }>("SELECT * FROM bridges")).map((r) => [`${r.a}|${r.b}`, r]));
  const out: BridgeView[] = [];
  for (const [k, p] of pairs) {
    const s = said.get(k);
    out.push({ a: p.a, b: p.b, reason: p.reason, aOk: Boolean(s?.a_ok), bOk: Boolean(s?.b_ok), confirmed: Boolean(s?.confirmed_at) });
  }
  return out;
}

/** the owner's side: their matches, and saying yes to one */
export async function myBridges(ownerId: string) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ? AND gx IS NOT NULL", [ownerId]);
  if (!room) return { roomId: null, list: [] };
  const all = await bridges();
  return { roomId: room.id, list: all.filter((b) => b.a === room.id || b.b === room.id) };
}

export async function agreeBridge(ownerId: string, other: string, yes: boolean) {
  const room = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ? AND gx IS NOT NULL", [ownerId]);
  if (!room) throw new AliveError("Your room needs to be on the map first.");
  const match = (await bridges()).find((b) => (b.a === room.id && b.b === other) || (b.b === room.id && b.a === other));
  if (!match) throw new AliveError("That island isn't one of your matches.");
  const mine = match.a === room.id ? "a_ok" : "b_ok";
  await run(`INSERT INTO bridges (a, b, ${mine}) VALUES (?, ?, ?) ON CONFLICT(a, b) DO UPDATE SET ${mine} = excluded.${mine}`, [match.a, match.b, yes ? 1 : 0]);
  const r = await q1<{ a_ok: number; b_ok: number; confirmed_at: string | null }>("SELECT a_ok, b_ok, confirmed_at FROM bridges WHERE a = ? AND b = ?", [match.a, match.b]);
  const both = Boolean(r?.a_ok && r?.b_ok);
  if (both && !r?.confirmed_at) {
    await run("UPDATE bridges SET confirmed_at = ? WHERE a = ? AND b = ?", [now(), match.a, match.b]);
    await logEvent("bridge", match.a, null, { a: match.a, b: match.b });
  } else if (!both && r?.confirmed_at) {
    await run("UPDATE bridges SET confirmed_at = NULL WHERE a = ? AND b = ?", [match.a, match.b]);
  }
  return { confirmed: both, waiting: !both && yes };
}
