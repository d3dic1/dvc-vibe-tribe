import "server-only";
import { getDb, q, q1, run, now, uid, logEvent } from "./db";
import { COLS, facts, ownerName, type CardFacts, type Row } from "./cards";

/**
 * My tribe and card trades. A visitor pins up to five cards as their tribe, which anyone on the map
 * can see by tapping them. Their tribe is also their shop window: you can ask for one of those cards
 * in return for one of yours, or just give a card away. The card itself changes hands, with its
 * serial number, edition, signature and art, so a No. 1 stays a No. 1.
 */

export class TradeError extends Error {}

export const TRIBE_SIZE = 5;
const TRADE_TTL = 24 * 3600_000;
const short = (v: string) => v.slice(0, 8);

async function withFacts(rows: Row[]) {
  const names = new Map<string, string | null>();
  const out: CardFacts[] = [];
  for (const r of rows) {
    if (!names.has(r.room_id)) names.set(r.room_id, await ownerName(r.room_id));
    out.push(await facts(r, names.get(r.room_id) ?? null));
  }
  return out;
}

const cardRow = (id: number) => q1<Row>(`SELECT ${COLS} FROM card_collects WHERE id = ?`, [id]);

/* ---------- my tribe ---------- */

export async function pinCard(visitor: string, id: number, pin: boolean) {
  if (!visitor) throw new TradeError("Missing visitor.");
  const row = await cardRow(id);
  if (!row || row.visitor !== visitor) throw new TradeError("That card isn't in your collection.");
  if (!pin) {
    await run("UPDATE card_collects SET pin = NULL WHERE id = ?", [id]);
  } else if (row.pin == null) {
    const taken = (await q<{ pin: number }>("SELECT pin FROM card_collects WHERE visitor = ? AND pin IS NOT NULL", [visitor])).map((r) => Number(r.pin));
    if (taken.length >= TRIBE_SIZE) throw new TradeError(`Your tribe holds ${TRIBE_SIZE} cards. Unpin one first.`);
    const slot = [1, 2, 3, 4, 5].find((n) => !taken.includes(n))!;
    await run("UPDATE card_collects SET pin = ? WHERE id = ?", [slot, id]);
  }
  return { tribe: await myTribe(visitor) };
}

export async function myTribe(visitor: string) {
  return withFacts(await q<Row>(`SELECT ${COLS} FROM card_collects WHERE visitor = ? AND pin IS NOT NULL ORDER BY pin`, [visitor]));
}

/** someone else on the map, by the short id the map knows them by */
async function resolve(who: string) {
  if (!/^[0-9a-f-]{8}$/i.test(who)) return null;
  return q1<{ visitor_id: string; name: string | null; avatar: string | null }>(
    "SELECT visitor_id, name, avatar FROM presence WHERE substr(visitor_id, 1, 8) = ? AND last_seen > ? ORDER BY last_seen DESC LIMIT 1",
    [who, new Date(Date.now() - 15 * 60_000).toISOString()],
  );
}

/** what you see when you tap another visitor: their name, character and tribe */
export async function tribeOf(who: string) {
  const p = await resolve(who);
  if (!p) throw new TradeError("That visitor has left the map.");
  const total = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM card_collects WHERE visitor = ?", [p.visitor_id]);
  return { id: who, name: p.name, avatar: p.avatar ?? "casual-m", cards: Number(total?.n ?? 0), tribe: await myTribe(p.visitor_id) };
}

/* ---------- trades ---------- */

type TradeRow = { id: string; from_visitor: string; from_name: string | null; to_visitor: string; give_id: number; want_id: number | null; status: string; created_at: string; decided_at: string | null };

async function has(visitor: string, roomId: string, variant: string) {
  return Boolean(await q1("SELECT 1 FROM card_collects WHERE visitor = ? AND room_id = ? AND variant = ?", [visitor, roomId, variant]));
}

export async function offerTrade(input: { visitor: unknown; name: unknown; to: unknown; give: unknown; want: unknown }) {
  const visitor = String(input.visitor ?? "").slice(0, 64);
  if (!visitor) throw new TradeError("Missing visitor.");
  const to = await resolve(String(input.to ?? ""));
  if (!to) throw new TradeError("That visitor has left the map.");
  if (to.visitor_id === visitor) throw new TradeError("That's you.");
  const give = await cardRow(Number(input.give));
  if (!give || give.visitor !== visitor) throw new TradeError("Pick a card from your own collection to offer.");
  let want: Row | null = null;
  if (input.want != null && input.want !== "") {
    want = await cardRow(Number(input.want));
    if (!want || want.visitor !== to.visitor_id || want.pin == null) throw new TradeError("You can only ask for a card in their tribe.");
    if (want.room_id === give.room_id && want.variant === give.variant) throw new TradeError("Those two cards are the same kind. Pick a different one.");
    if (await has(visitor, want.room_id, want.variant)) throw new TradeError("You already have that card.");
  }
  if (await has(to.visitor_id, give.room_id, give.variant)) throw new TradeError("They already have that card.");
  const busy = await q1<{ n: number }>("SELECT COUNT(*) AS n FROM trades WHERE from_visitor = ? AND status = 'pending' AND created_at > ?", [visitor, new Date(Date.now() - TRADE_TTL).toISOString()]);
  if (Number(busy?.n ?? 0) >= 3) throw new TradeError("You have 3 offers waiting already. Cancel one or wait for an answer.");
  const dup = await q1("SELECT 1 FROM trades WHERE from_visitor = ? AND give_id = ? AND status = 'pending'", [visitor, give.id]);
  if (dup) throw new TradeError("That card is already in an offer.");
  const name = typeof input.name === "string" ? input.name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 24) || null : null;
  const id = uid("t_");
  await run("INSERT INTO trades (id, from_visitor, from_name, to_visitor, give_id, want_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)", [
    id,
    visitor,
    name,
    to.visitor_id,
    give.id,
    want?.id ?? null,
    now(),
  ]);
  await logEvent("trade", null, short(visitor), { to: short(to.visitor_id), state: "offer", from: name, gift: !want });
  return { id, status: "pending" };
}

async function view(t: TradeRow) {
  const [give, want] = await withFacts([await cardRow(t.give_id), t.want_id ? await cardRow(t.want_id) : null].filter(Boolean) as Row[]);
  return { id: t.id, from: t.from_name, give: give ?? null, want: t.want_id ? (want ?? null) : null, at: t.created_at, status: t.status };
}

/** offers waiting for you, and your own that are still open */
export async function tradesFor(visitor: string) {
  if (!visitor) return { incoming: [], outgoing: [] };
  const since = new Date(Date.now() - TRADE_TTL).toISOString();
  const inc = await q<TradeRow>("SELECT * FROM trades WHERE to_visitor = ? AND status = 'pending' AND created_at > ? ORDER BY created_at LIMIT 10", [visitor, since]);
  const out = await q<TradeRow>("SELECT * FROM trades WHERE from_visitor = ? AND status = 'pending' AND created_at > ? ORDER BY created_at LIMIT 10", [visitor, since]);
  return { incoming: await Promise.all(inc.map(view)), outgoing: await Promise.all(out.map(view)) };
}

export async function answerTrade(visitor: string, id: string, accept: boolean) {
  const t = await q1<TradeRow>("SELECT * FROM trades WHERE id = ? AND to_visitor = ?", [id, visitor]);
  if (!t || t.status !== "pending") throw new TradeError("That offer is no longer open.");
  if (Date.parse(t.created_at) < Date.now() - TRADE_TTL) throw new TradeError("That offer ran out after a day.");
  const me = await q1<{ name: string | null }>("SELECT name FROM presence WHERE visitor_id = ?", [visitor]);
  if (!accept) {
    await run("UPDATE trades SET status = 'declined', decided_at = ? WHERE id = ?", [now(), id]);
    await logEvent("trade", null, short(visitor), { to: short(t.from_visitor), state: "declined", from: me?.name ?? null });
    return { status: "declined" };
  }
  const give = await cardRow(t.give_id);
  const want = t.want_id ? await cardRow(t.want_id) : null;
  const gone = () => run("UPDATE trades SET status = 'void', decided_at = ? WHERE id = ?", [now(), id]);
  if (!give || give.visitor !== t.from_visitor) {
    await gone();
    throw new TradeError("They don't have that card any more.");
  }
  if (t.want_id && (!want || want.visitor !== visitor)) {
    await gone();
    throw new TradeError("You don't have the card they asked for any more.");
  }
  if (await has(visitor, give.room_id, give.variant)) throw new TradeError("You already have that card.");
  if (want && (await has(t.from_visitor, want.room_id, want.variant))) throw new TradeError("They have that card already.");
  // both cards change hands at once, leave their tribes, and any other offers for them close
  const t2 = now();
  const stmts = [
    { sql: "UPDATE card_collects SET visitor = ?, pin = NULL WHERE id = ?", args: [visitor, give.id] },
    ...(want ? [{ sql: "UPDATE card_collects SET visitor = ?, pin = NULL WHERE id = ?", args: [t.from_visitor, want.id] }] : []),
    { sql: "UPDATE trades SET status = 'accepted', decided_at = ? WHERE id = ?", args: [t2, id] },
    {
      sql: "UPDATE trades SET status = 'void', decided_at = ? WHERE status = 'pending' AND id != ? AND (give_id IN (?, ?) OR want_id IN (?, ?))",
      args: [t2, id, give.id, want?.id ?? -1, give.id, want?.id ?? -1],
    },
  ];
  await (await getDb()).batch(stmts, "write");
  await logEvent("trade", null, short(visitor), { to: short(t.from_visitor), state: "accepted", from: me?.name ?? null, gift: !want });
  return { status: "accepted" };
}

export async function cancelTrade(visitor: string, id: string) {
  await run("UPDATE trades SET status = 'cancelled', decided_at = ? WHERE id = ? AND from_visitor = ? AND status = 'pending'", [now(), id, visitor]);
  return { status: "cancelled" };
}
