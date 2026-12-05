import "server-only";
import { createClient, type Client, type InValue } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT NOT NULL,
    display_name TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    is_member INTEGER NOT NULL DEFAULT 0,
    paid_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    label TEXT,
    key_hash TEXT UNIQUE NOT NULL,
    prefix TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    revoked_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS connections (
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    agent TEXT,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    PRIMARY KEY (user_id, kind)
  )`,
  `CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    gx INTEGER,
    gy INTEGER,
    approved_version_id TEXT,
    created_at TEXT NOT NULL,
    approved_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS room_versions (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    status TEXT NOT NULL,
    source TEXT NOT NULL,
    spec TEXT,
    profile TEXT NOT NULL,
    image BLOB,
    note TEXT,
    created_at TEXT NOT NULL,
    submitted_at TEXT,
    reviewed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS votes (
    user_id TEXT NOT NULL,
    room_id TEXT NOT NULL,
    value INTEGER NOT NULL,
    PRIMARY KEY (user_id, room_id)
  )`,
  `CREATE TABLE IF NOT EXISTS vote_bonus (
    room_id TEXT PRIMARY KEY,
    value INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS updates (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    text TEXT NOT NULL,
    url TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS trails (
    a TEXT NOT NULL,
    b TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (a, b)
  )`,
  `CREATE TABLE IF NOT EXISTS presence (
    visitor_id TEXT PRIMARY KEY,
    room_id TEXT,
    last_seen TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS guestbook (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    name TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    room_id TEXT,
    actor TEXT,
    data TEXT,
    created_at TEXT NOT NULL
  )`,
  // courier quests: an owner asks the tribe for an introduction, visitors carry it to an island that fits
  `CREATE TABLE IF NOT EXISTS quests (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    ask TEXT NOT NULL,
    created_at TEXT NOT NULL,
    closed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS deliveries (
    id TEXT PRIMARY KEY,
    quest_id TEXT NOT NULL,
    to_room_id TEXT NOT NULL,
    courier TEXT NOT NULL,
    visitor TEXT,
    created_at TEXT NOT NULL
  )`,
  // trading cards: one row per visitor, island and variant; the row's rank is the card's serial number
  `CREATE TABLE IF NOT EXISTS card_collects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id TEXT NOT NULL,
    version_id TEXT,
    visitor TEXT NOT NULL,
    name TEXT,
    variant TEXT NOT NULL,
    votes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    signed_at TEXT,
    sign_note TEXT,
    UNIQUE (room_id, visitor, variant)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cards_room ON card_collects(room_id, id)`,
  // ask the island: visitors' questions, answered from the profile, by the owner, or by their agent
  `CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    visitor TEXT NOT NULL,
    name TEXT,
    text TEXT NOT NULL,
    answer TEXT,
    answered_by TEXT,
    created_at TEXT NOT NULL,
    answered_at TEXT,
    hidden INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_questions_room ON questions(room_id, created_at)`,
  // card trades between visitors: one card for another, or a gift
  `CREATE TABLE IF NOT EXISTS trades (
    id TEXT PRIMARY KEY,
    from_visitor TEXT NOT NULL,
    from_name TEXT,
    to_visitor TEXT NOT NULL,
    give_id INTEGER NOT NULL,
    want_id INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    decided_at TEXT
  )`,
  // the owner's spoken intro, played by the mainframe; it goes through review like any change
  `CREATE TABLE IF NOT EXISTS intros (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    mime TEXT NOT NULL,
    data TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    note TEXT,
    created_at TEXT NOT NULL,
    reviewed_at TEXT
  )`,
  // coins: earned by exploring, given to rooms or the Tribe Center jar (play money, never real)
  `CREATE TABLE IF NOT EXISTS coin_earn (
    visitor TEXT NOT NULL,
    reason TEXT NOT NULL,
    ref TEXT NOT NULL,
    amount INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (visitor, reason, ref)
  )`,
  `CREATE TABLE IF NOT EXISTS donations (
    id TEXT PRIMARY KEY,
    room_id TEXT,
    visitor TEXT NOT NULL,
    name TEXT,
    amount INTEGER NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL,
    thanked_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_donations_room ON donations(room_id, created_at)`,
  // matchmaker bridges: owners who could help each other; a bridge is built once both say yes
  `CREATE TABLE IF NOT EXISTS bridges (
    a TEXT NOT NULL,
    b TEXT NOT NULL,
    a_ok INTEGER NOT NULL DEFAULT 0,
    b_ok INTEGER NOT NULL DEFAULT 0,
    confirmed_at TEXT,
    PRIMARY KEY (a, b)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_trades_to ON trades(to_visitor, status)`,
  `CREATE INDEX IF NOT EXISTS idx_trades_from ON trades(from_visitor, status)`,
  `CREATE INDEX IF NOT EXISTS idx_events_time ON events(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_versions_room ON room_versions(room_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_versions_status ON room_versions(status)`,
];

/** bump when SCHEMA gains a table, so a long-running dev server re-applies it */
const SCHEMA_VERSION = 7;
/** columns added to tables that already exist; each one is skipped when it's there */
const COLUMNS = [
  // walkable world: where each visitor stands and which character they picked
  "ALTER TABLE presence ADD COLUMN x REAL",
  "ALTER TABLE presence ADD COLUMN z REAL",
  "ALTER TABLE presence ADD COLUMN avatar TEXT",
  "ALTER TABLE presence ADD COLUMN name TEXT",
  // a card's art travels with it when it's traded; pin is its slot in the holder's tribe (1-5)
  "ALTER TABLE card_collects ADD COLUMN art TEXT",
  "ALTER TABLE card_collects ADD COLUMN pin INTEGER",
  // a launch can be scheduled: a countdown shows until then
  "ALTER TABLE updates ADD COLUMN at TEXT",
  // owners online light a lantern on their island
  "ALTER TABLE users ADD COLUMN last_seen TEXT",
];
type G = typeof globalThis & { __vtDb?: { client: Client; ready: Promise<void>; v?: number } };
const g = globalThis as G;

function makeClient(): Client {
  const url = process.env.DATABASE_URL ?? "file:data/vibetribe.db";
  if (url.startsWith("file:")) {
    const file = url.slice(5);
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  return createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
}

export async function getDb(): Promise<Client> {
  if (g.__vtDb && g.__vtDb.v !== SCHEMA_VERSION) {
    const { client, ready } = g.__vtDb;
    g.__vtDb = {
      client,
      v: SCHEMA_VERSION,
      ready: ready.then(async () => {
        for (const stmt of SCHEMA) await client.execute(stmt);
        for (const stmt of COLUMNS) await client.execute(stmt).catch(() => {});
      }),
    };
  }
  if (!g.__vtDb) {
    const client = makeClient();
    const ready = (async () => {
      for (const stmt of SCHEMA) await client.execute(stmt);
      for (const stmt of COLUMNS) await client.execute(stmt).catch(() => {});
      const { seedIfEmpty } = await import("./seed");
      await seedIfEmpty(client);
    })();
    g.__vtDb = { client, ready, v: SCHEMA_VERSION };
    ready.catch(() => {
      g.__vtDb = undefined;
    });
  }
  await g.__vtDb.ready;
  return g.__vtDb.client;
}

export async function q<T = Record<string, unknown>>(sql: string, args: InValue[] = []): Promise<T[]> {
  const db = await getDb();
  const res = await db.execute({ sql, args });
  // plain objects, so rows can go straight from a server component to a client one
  return res.rows.map((row) => Object.fromEntries(res.columns.map((c, i) => [c, row[i]]))) as unknown as T[];
}

export async function q1<T = Record<string, unknown>>(sql: string, args: InValue[] = []): Promise<T | null> {
  const rows = await q<T>(sql, args);
  return rows[0] ?? null;
}

export async function run(sql: string, args: InValue[] = []) {
  const db = await getDb();
  return db.execute({ sql, args });
}

export const now = () => new Date().toISOString();
export const uid = (p = "") => p + crypto.randomUUID().replace(/-/g, "").slice(0, 16);

/**
 * Shared moments in the world (a vote, a paper-plane note, a launch, an emote). The presence heartbeat
 * hands each visitor the ones they have not seen, so everyone on the map sees petals, planes and fireworks.
 */
export type WorldEventKind = "vote" | "note" | "launch" | "emote" | "raise" | "rebuild" | "delivery" | "agent" | "answer" | "signed" | "trade" | "bell" | "wave" | "coins" | "thanks" | "jar" | "bridge";
export async function logEvent(kind: WorldEventKind, roomId: string | null, actor: string | null, data: Record<string, unknown> = {}) {
  await run("INSERT INTO events (kind, room_id, actor, data, created_at) VALUES (?, ?, ?, ?, ?)", [kind, roomId, actor, JSON.stringify(data), now()]).catch(() => {});
  // keep a day of history at most
  if (Math.random() < 0.05) await run("DELETE FROM events WHERE created_at < ?", [new Date(Date.now() - 864e5).toISOString()]).catch(() => {});
}
