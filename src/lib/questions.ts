import "server-only";
import { q, q1, run, now, uid, logEvent } from "./db";
import type { Profile } from "./spec";
import { hoursSummary } from "./hours";

/**
 * Ask the island. A visitor asks an owner something. If the owner's profile already says it (the
 * price, where they are, when they're around, how to reach them) the island answers at once, from
 * the profile, and only the visitor sees that. Anything else waits for the owner or their AI agent,
 * who answers through Your room or MCP; those answers go on the island's public Q&A board.
 */

export class QuestionError extends Error {}

export type Question = {
  id: string;
  name: string | null;
  text: string;
  answer: string | null;
  answeredBy: "profile" | "owner" | "agent" | null;
  at: string;
  answeredAt: string | null;
};

type Row = { id: string; room_id: string; visitor: string; name: string | null; text: string; answer: string | null; answered_by: string | null; created_at: string; answered_at: string | null; hidden: number };

const toQ = (r: Row): Question => ({
  id: r.id,
  name: r.name,
  text: r.text,
  answer: r.answer,
  answeredBy: (r.answered_by as Question["answeredBy"]) ?? null,
  at: r.created_at,
  answeredAt: r.answered_at,
});

/** what the profile can answer by itself, in plain words; null when it's a question for the owner */
export function fromProfile(p: Profile, text: string): string | null {
  const t = ` ${text.toLowerCase()} `;
  const has = (...w: string[]) => w.some((x) => t.includes(x));
  const parts: string[] = [];
  if (has("price", "cost", "how much", " fee", "charge", "pricing", "pay ", "cheap", "expensive", "rate"))
    if (p.price) parts.push(`Price: ${p.price}.`);
  if (has("where", "located", "based", "location", "country", "city", "timezone", "time zone"))
    if (p.location || p.country) parts.push(`${p.owner ?? p.name} is in ${[p.location, p.country].filter(Boolean).join(", ")}.`);
  if (has("open", "hours", "when are you", "online", "around", "available", "reply", "respond"))
    if (p.hours) parts.push(`Usually around: ${hoursSummary(p.hours)}.`);
  if (has("hire", "freelance", "for work", "available for", "take on", "client"))
    if (p.availableForWork !== undefined) parts.push(p.availableForWork ? "They're open to new work." : "They're not taking new work right now.");
  if (has("contact", "email", "reach", "talk to", "get in touch", "message", "call ", "book"))
    parts.push(p.contact ? `Reach them here: ${p.contact.label}, ${p.contact.url}` : `Start here: ${p.cta.label}, ${p.cta.url}`);
  if (has("who is it for", "who is this for", "audience", "for whom", "customers", "who uses"))
    if (p.audience) parts.push(`It's for ${p.audience.replace(/\.$/, "")}.`);
  if (has("what problem", "what do you do", "what does", "what is ", "what's ", "solve"))
    parts.push(p.problem ? `${p.tagline} ${p.problem}` : p.tagline);
  if (has("skills", "stack", "tech", "tools", "good at", "speciali"))
    if (p.skills?.length) parts.push(`Skills: ${p.skills.join(", ")}.`);
  if (has("how many", "users", "customers", "sales", "subscribers", "traction"))
    if (p.stat) parts.push(`${p.stat.value} ${p.stat.label}, as of ${p.stat.asOf}.`);
  return parts.length ? parts.join(" ") : null;
}

async function roomProfile(roomId: string) {
  const r = await q1<{ profile: string; gx: number | null }>(
    "SELECT v.profile, r.gx FROM rooms r JOIN room_versions v ON v.id = r.approved_version_id WHERE r.id = ?",
    [roomId],
  );
  if (!r || r.gx == null) return null;
  return JSON.parse(r.profile) as Profile;
}

export async function askQuestion(input: { roomId: unknown; visitor: unknown; name: unknown; text: unknown }) {
  const roomId = String(input.roomId ?? "");
  const visitor = String(input.visitor ?? "").slice(0, 64);
  const text = String(input.text ?? "").replace(/\s+/g, " ").trim();
  if (!visitor) throw new QuestionError("Missing visitor.");
  if (text.length < 4 || text.length > 280) throw new QuestionError("Ask in 4 to 280 characters.");
  if (/https?:\/\//i.test(text)) throw new QuestionError("Leave links out of questions.");
  const p = await roomProfile(roomId);
  if (!p) throw new QuestionError("That island is not on the map.");
  const waiting = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE room_id = ? AND visitor = ? AND answer IS NULL", [roomId, visitor]);
  if (Number(waiting?.n ?? 0) >= 3) throw new QuestionError("You have 3 questions waiting here already. Give the owner a moment to answer.");
  const name = typeof input.name === "string" ? input.name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 24) || null : null;
  const instant = fromProfile(p, text);
  const id = uid("q_");
  const t = now();
  // answered from the profile: private to the asker, but the owner still sees it and can say more
  await run(
    "INSERT INTO questions (id, room_id, visitor, name, text, answer, answered_by, created_at, answered_at, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [id, roomId, visitor, name, text, instant, instant ? "profile" : null, t, instant ? t : null, instant ? 1 : 0],
  );
  const { earn } = await import("./alive");
  // one reward per island, so asking is worth it but spamming is not
  await earn(visitor, "question", roomId);
  return { question: toQ((await q1<Row>("SELECT * FROM questions WHERE id = ?", [id]))!) };
}

/** the island's public board, plus the asker's own questions when a visitor is given */
export async function questionsFor(roomId: string, visitor: string | null) {
  const board = await q<Row>(
    "SELECT * FROM questions WHERE room_id = ? AND hidden = 0 AND answer IS NOT NULL AND answered_by IN ('owner', 'agent') ORDER BY answered_at DESC LIMIT 12",
    [roomId],
  );
  const mine = visitor ? await q<Row>("SELECT * FROM questions WHERE room_id = ? AND visitor = ? ORDER BY created_at DESC LIMIT 10", [roomId, visitor.slice(0, 64)]) : [];
  return { board: board.map(toQ), mine: mine.map(toQ) };
}

async function ownRoom(ownerId: string) {
  const r = await q1<{ id: string }>("SELECT id FROM rooms WHERE owner_id = ?", [ownerId]);
  if (!r) throw new QuestionError("You don't have an island yet.");
  return r.id;
}

export async function listQuestions(ownerId: string, which: "open" | "all") {
  const roomId = await ownRoom(ownerId);
  const rows = await q<Row>(
    which === "open"
      ? "SELECT * FROM questions WHERE room_id = ? AND hidden = 0 AND (answer IS NULL) ORDER BY created_at LIMIT 30"
      : "SELECT * FROM questions WHERE room_id = ? ORDER BY created_at DESC LIMIT 60",
    [roomId],
  );
  return rows.map((r) => ({ ...toQ(r), hidden: Boolean(r.hidden) }));
}

export async function answerQuestion(ownerId: string, id: string, answer: string, by: "owner" | "agent") {
  const roomId = await ownRoom(ownerId);
  const a = answer.replace(/\s+/g, " ").trim();
  if (a.length < 2 || a.length > 400) throw new QuestionError("Answers are 2 to 400 characters.");
  const row = await q1<Row>("SELECT * FROM questions WHERE id = ? AND room_id = ?", [id, roomId]);
  if (!row) throw new QuestionError("That question was not found on your island.");
  await run("UPDATE questions SET answer = ?, answered_by = ?, answered_at = ?, hidden = 0 WHERE id = ?", [a, by, now(), id]);
  // the visitor sees a paper plane bring the answer back, if they're on the map
  await logEvent("answer", roomId, null, { to: row.visitor.slice(0, 8), by });
  return { id, answered: true, visibility: "public on the island's Q&A board" };
}

export async function hideQuestion(ownerId: string, id: string) {
  const roomId = await ownRoom(ownerId);
  await run("UPDATE questions SET hidden = 1 WHERE id = ? AND room_id = ?", [id, roomId]);
  return { id, hidden: true };
}
