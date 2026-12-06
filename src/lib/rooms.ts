import "server-only";
import { q, q1, run, now, uid, logEvent } from "./db";
import type { Profile, RoomSpec } from "./spec";

export type VersionStatus = "draft" | "submitted" | "approved" | "rejected" | "superseded";
export type VersionSource = "mcp" | "api" | "png" | "seed" | "web";

export type PublicRoom = {
  id: string;
  slug: string;
  gx: number;
  gy: number;
  versionId: string;
  spec: RoomSpec | null;
  hasImage: boolean;
  profile: Profile;
  net: number;
  approvedAt: string | null;
  beacon: { text: string; url: string | null; at: string; boosts?: number } | null;
  updates: { id: string; text: string; url: string | null; at: string; boosts?: number }[];
  /** the owner recorded a spoken intro that the mainframe plays */
  hasIntro?: boolean;
  /** a launch the owner scheduled: the island counts down to it */
  launch?: { text: string; at: string } | null;
};

type VersionRow = {
  id: string;
  room_id: string;
  status: VersionStatus;
  source: VersionSource;
  spec: string | null;
  profile: string;
  has_image: number;
  note: string | null;
  created_at: string;
  submitted_at: string | null;
  reviewed_at: string | null;
};

const VERSION_COLS =
  "v.id, v.room_id, v.status, v.source, v.spec, v.profile, (v.image IS NOT NULL) AS has_image, v.note, v.created_at, v.submitted_at, v.reviewed_at";

export const PLAZA = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

const BEACON_HOURS = 48;

export async function listPublicRooms(): Promise<PublicRoom[]> {
  const rows = await q<VersionRow & { slug: string; gx: number; gy: number; approved_at: string | null; featured_order: string | null }>(
    `SELECT ${VERSION_COLS}, r.slug, r.gx, r.gy, r.approved_at, r.featured_order
     FROM rooms r JOIN room_versions v ON v.id = r.approved_version_id
     WHERE r.gx IS NOT NULL`,
  );
  const votes = await q<{ room_id: string; net: number }>(
    `SELECT room_id, SUM(value) AS net FROM (
       SELECT room_id, value FROM votes UNION ALL SELECT room_id, value FROM vote_bonus
     ) GROUP BY room_id`,
  );
  const netBy = new Map(votes.map((v) => [v.room_id, Number(v.net)]));
  // a scheduled launch counts down until its time, then behaves like any other launch
  const ups = await q<{ id: string; room_id: string; text: string; url: string | null; created_at: string }>(
    "SELECT id, room_id, text, url, COALESCE(at, created_at) AS created_at FROM updates WHERE COALESCE(at, created_at) <= ? ORDER BY created_at DESC",
    [now()],
  );
  const soon = await q<{ room_id: string; text: string; at: string }>("SELECT room_id, text, at FROM updates WHERE at > ? ORDER BY at", [now()]);
  const { roomsWithIntro } = await import("./alive");
  const intros = await roomsWithIntro();
  const { boostMap } = await import("./social");
  const boosts = await boostMap(ups.map((u) => u.id));
  const cutoff = Date.now() - BEACON_HOURS * 3600_000;
  return rows.map((r) => {
    const mine = ups.filter((u) => u.room_id === r.room_id);
    const latest = mine[0];
    const profile = JSON.parse(r.profile) as Profile;
    // the owner's chosen order for featured work: titles in that order first, the rest after
    if (r.featured_order && profile.featured?.length) {
      const order = JSON.parse(r.featured_order) as string[];
      const rank = (t: string) => (order.includes(t) ? order.indexOf(t) : 99);
      profile.featured = [...profile.featured].sort((a, b) => rank(a.title) - rank(b.title));
    }
    return {
      id: r.room_id,
      slug: r.slug,
      gx: Number(r.gx),
      gy: Number(r.gy),
      versionId: r.id,
      spec: r.spec ? (JSON.parse(r.spec) as RoomSpec) : null,
      hasImage: Boolean(r.has_image),
      profile,
      net: netBy.get(r.room_id) ?? 0,
      approvedAt: r.approved_at,
      beacon:
        latest && Date.parse(latest.created_at) > cutoff
          ? { text: latest.text, url: latest.url, at: latest.created_at, boosts: boosts.get(latest.id) ?? 0 }
          : null,
      updates: mine.slice(0, 6).map((u) => ({ id: u.id, text: u.text, url: u.url, at: u.created_at, boosts: boosts.get(u.id) ?? 0 })),
      hasIntro: intros.has(r.room_id),
      launch: (() => {
        const l = soon.find((s) => s.room_id === r.room_id);
        return l ? { text: l.text, at: l.at } : null;
      })(),
    };
  });
}

export async function getTrails() {
  return q<{ a: string; b: string; count: number }>("SELECT a, b, count FROM trails WHERE count > 0");
}

export async function recordTrail(from: string, to: string) {
  if (from === to) return;
  const [a, b] = from < to ? [from, to] : [to, from];
  await run(
    "INSERT INTO trails (a, b, count) VALUES (?, ?, 1) ON CONFLICT(a, b) DO UPDATE SET count = count + 1",
    [a, b],
  );
}

/* ---------- placement ---------- */

const key = (x: number, y: number) => `${x},${y}`;

export async function occupiedCells(): Promise<Set<string>> {
  const rows = await q<{ gx: number; gy: number }>("SELECT gx, gy FROM rooms WHERE gx IS NOT NULL");
  const s = new Set(PLAZA.map(([x, y]) => key(x, y)));
  rows.forEach((r) => s.add(key(Number(r.gx), Number(r.gy))));
  return s;
}

/** Free cells that share an edge with the plaza or with an approved room. */
export function openPlots(occupied: Set<string>): [number, number][] {
  const out = new Map<string, [number, number]>();
  for (const k of occupied) {
    const [x, y] = k.split(",").map(Number);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nk = key(x + dx, y + dy);
      if (!occupied.has(nk)) out.set(nk, [x + dx, y + dy]);
    }
  }
  return [...out.values()];
}

function plotScore([x, y]: [number, number]) {
  const dx = x - 0.5;
  const dy = y - 0.5;
  // closest to the arch first, then sweep clockwise so the city grows evenly
  return Math.hypot(dx, dy) * 100 + ((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 10;
}

export async function choosePlot(preferNeighborSlug?: string): Promise<[number, number]> {
  const occ = await occupiedCells();
  let plots = openPlots(occ);
  if (preferNeighborSlug) {
    const n = await q1<{ gx: number; gy: number }>("SELECT gx, gy FROM rooms WHERE slug = ? AND gx IS NOT NULL", [
      preferNeighborSlug,
    ]);
    if (n) {
      const near = plots.filter(([x, y]) => Math.abs(x - Number(n.gx)) + Math.abs(y - Number(n.gy)) === 1);
      if (near.length) plots = near;
    }
  }
  plots.sort((a, b) => plotScore(a) - plotScore(b));
  return plots[0];
}

/* ---------- owner side ---------- */

export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "room"
  );
}

/** the room a member builds: their own, or one they were invited to as a collaborator */
export async function roomForOwner(ownerId: string) {
  type R = { id: string; slug: string; gx: number | null; gy: number | null; approved_version_id: string | null };
  return (
    (await q1<R>("SELECT id, slug, gx, gy, approved_version_id FROM rooms WHERE owner_id = ?", [ownerId])) ??
    (await q1<R>("SELECT r.id, r.slug, r.gx, r.gy, r.approved_version_id FROM collaborators c JOIN rooms r ON r.id = c.room_id WHERE c.user_id = ? ORDER BY c.created_at LIMIT 1", [ownerId]))
  );
}

/** owners and their invited collaborators can edit a room */
export async function canEditRoom(userId: string, roomId: string) {
  return Boolean(
    (await q1("SELECT 1 FROM rooms WHERE id = ? AND owner_id = ?", [roomId, userId])) ?? (await q1("SELECT 1 FROM collaborators WHERE room_id = ? AND user_id = ?", [roomId, userId])),
  );
}

async function ensureRoom(ownerId: string, name: string) {
  const existing = await roomForOwner(ownerId);
  if (existing) return existing;
  let slug = slugify(name);
  let i = 2;
  while (await q1("SELECT 1 FROM rooms WHERE slug = ?", [slug])) slug = `${slugify(name)}-${i++}`;
  const id = uid("room_");
  await run("INSERT INTO rooms (id, owner_id, slug, created_at) VALUES (?, ?, ?, ?)", [id, ownerId, slug, now()]);
  return { id, slug, gx: null, gy: null, approved_version_id: null };
}

export async function createDraft(opts: {
  ownerId: string;
  source: VersionSource;
  spec?: RoomSpec | null;
  profile?: Profile | null;
  image?: Uint8Array | null;
}) {
  // Fill gaps from the newest version so an image-only or profile-only draft is still complete.
  const existing = await roomForOwner(opts.ownerId);
  let prev: VersionRow | null = null;
  if (existing) {
    prev = await q1<VersionRow>(
      `SELECT ${VERSION_COLS} FROM room_versions v WHERE v.room_id = ? ORDER BY v.created_at DESC LIMIT 1`,
      [existing.id],
    );
  }
  const profile = opts.profile ?? (prev ? (JSON.parse(prev.profile) as Profile) : null);
  if (!profile) throw new DraftError("Add a profile first: name, tagline, category, story and a call to action.");
  const room = existing ?? (await ensureRoom(opts.ownerId, profile.name));

  let image: Uint8Array | null = opts.image ?? null;
  let spec: RoomSpec | null = opts.spec ?? null;
  if (!opts.image && !opts.spec && prev) {
    spec = prev.spec ? (JSON.parse(prev.spec) as RoomSpec) : null;
    if (prev.has_image) {
      const r = await q1<{ image: ArrayBuffer }>("SELECT image FROM room_versions WHERE id = ?", [prev.id]);
      image = r?.image ? new Uint8Array(r.image) : null;
    }
  }
  if (!spec && !image) {
    // A profile-only draft still needs something to stand on: use a plain starter room.
    spec = starterSpec(profile);
  }
  const id = uid("ver_");
  await run(
    `INSERT INTO room_versions (id, room_id, status, source, spec, profile, image, created_at)
     VALUES (?, ?, 'draft', ?, ?, ?, ?, ?)`,
    [id, room.id, opts.source, spec ? JSON.stringify(spec) : null, JSON.stringify(profile), image, now()],
  );
  return { versionId: id, roomId: room.id, slug: room.slug };
}

export class DraftError extends Error {}

export function starterSpec(p: Profile): RoomSpec {
  return {
    floor: { pattern: "boards", tone: "#2A3350" },
    walls: { back: "both", tone: "#222B44" },
    accent: "#F4B860",
    sign: { text: p.name.slice(0, 14), style: "board" },
    screen: { mode: "terminal" },
    props: [
      { kind: "desk", u: 0.6, v: 1.6 },
      { kind: "laptop", u: 0.9, v: 1.8 },
      { kind: "plant", u: 0.3, v: 0.3 },
    ],
  };
}

export async function versionsForOwner(ownerId: string) {
  const room = await roomForOwner(ownerId);
  if (!room) return { room: null, versions: [] as ReturnType<typeof shapeVersion>[] };
  const rows = await q<VersionRow>(
    `SELECT ${VERSION_COLS} FROM room_versions v WHERE v.room_id = ? ORDER BY v.created_at DESC LIMIT 30`,
    [room.id],
  );
  return { room, versions: rows.map(shapeVersion) };
}

export function shapeVersion(r: VersionRow) {
  return {
    id: r.id,
    roomId: r.room_id,
    status: r.status,
    source: r.source,
    spec: r.spec ? (JSON.parse(r.spec) as RoomSpec) : null,
    profile: JSON.parse(r.profile) as Profile,
    hasImage: Boolean(r.has_image),
    note: r.note,
    createdAt: r.created_at,
    submittedAt: r.submitted_at,
    reviewedAt: r.reviewed_at,
  };
}
export type VersionView = ReturnType<typeof shapeVersion>;

export async function getVersion(id: string) {
  const r = await q1<VersionRow & { owner_id: string; slug: string; gx: number | null; gy: number | null }>(
    `SELECT ${VERSION_COLS}, r.owner_id, r.slug, r.gx, r.gy FROM room_versions v JOIN rooms r ON r.id = v.room_id WHERE v.id = ?`,
    [id],
  );
  if (!r) return null;
  return { ...shapeVersion(r), ownerId: r.owner_id, slug: r.slug, gx: r.gx, gy: r.gy };
}

export async function submitVersion(ownerId: string, versionId: string) {
  const v = await getVersion(versionId);
  if (!v || !(await canEditRoom(ownerId, v.roomId))) throw new DraftError("That draft does not exist or is not yours.");
  if (v.status !== "draft" && v.status !== "rejected")
    throw new DraftError(`This version is already ${v.status}.`);
  // Only one version waits in the queue at a time.
  await run("UPDATE room_versions SET status = 'superseded' WHERE room_id = ? AND status = 'submitted'", [v.roomId]);
  await run("UPDATE room_versions SET status = 'submitted', submitted_at = ?, note = NULL WHERE id = ?", [
    now(),
    versionId,
  ]);
  return v;
}

export async function reviewQueue() {
  const rows = await q<VersionRow & { slug: string; username: string; gx: number | null }>(
    `SELECT ${VERSION_COLS}, r.slug, r.gx, u.username FROM room_versions v
     JOIN rooms r ON r.id = v.room_id JOIN users u ON u.id = r.owner_id
     WHERE v.status = 'submitted' ORDER BY v.submitted_at ASC`,
  );
  return rows.map((r) => ({ ...shapeVersion(r), slug: r.slug, owner: r.username, isNew: r.gx == null }));
}

export async function approveVersion(versionId: string) {
  const v = await getVersion(versionId);
  if (!v) throw new DraftError("Version not found.");
  if (v.status !== "submitted") throw new DraftError(`Only submitted versions can be approved (this one is ${v.status}).`);
  let gx = v.gx;
  let gy = v.gy;
  if (gx == null || gy == null) {
    [gx, gy] = await choosePlot(v.spec?.preferNeighbor);
  }
  const before = await q1<{ approved_at: string | null }>("SELECT approved_at FROM rooms WHERE id = ?", [v.roomId]);
  await run("UPDATE room_versions SET status = 'superseded' WHERE room_id = ? AND status = 'approved'", [v.roomId]);
  await run("UPDATE room_versions SET status = 'approved', reviewed_at = ? WHERE id = ?", [now(), versionId]);
  await run(
    "UPDATE rooms SET approved_version_id = ?, gx = ?, gy = ?, approved_at = COALESCE(approved_at, ?) WHERE id = ?",
    [versionId, gx, gy, now(), v.roomId],
  );
  // everyone on the map sees it: a new island rises out of the clouds, an updated one rebuilds in place
  await logEvent(before?.approved_at ? "rebuild" : "raise", v.roomId, null, { slug: v.slug });
  return { slug: v.slug, gx, gy };
}

export async function rejectVersion(versionId: string, note: string) {
  const v = await getVersion(versionId);
  if (!v) throw new DraftError("Version not found.");
  await run("UPDATE room_versions SET status = 'rejected', note = ?, reviewed_at = ? WHERE id = ?", [
    note,
    now(),
    versionId,
  ]);
}

export async function castVote(userId: string, roomId: string, value: -1 | 0 | 1) {
  if (value === 0) await run("DELETE FROM votes WHERE user_id = ? AND room_id = ?", [userId, roomId]);
  else
    await run(
      "INSERT INTO votes (user_id, room_id, value) VALUES (?, ?, ?) ON CONFLICT(user_id, room_id) DO UPDATE SET value = excluded.value",
      [userId, roomId, value],
    );
  const r = await q1<{ net: number }>(
    `SELECT COALESCE(SUM(value), 0) AS net FROM (
       SELECT value FROM votes WHERE room_id = ? UNION ALL SELECT value FROM vote_bonus WHERE room_id = ?)`,
    [roomId, roomId],
  );
  return Number(r?.net ?? 0);
}

export async function myVotes(userId: string) {
  const rows = await q<{ room_id: string; value: number }>("SELECT room_id, value FROM votes WHERE user_id = ?", [
    userId,
  ]);
  return Object.fromEntries(rows.map((r) => [r.room_id, Number(r.value)]));
}

export async function postUpdate(roomId: string, text: string, url?: string | null, at?: string | null) {
  const id = uid("upd_");
  await run("INSERT INTO updates (id, room_id, text, url, created_at, at) VALUES (?, ?, ?, ?, ?, ?)", [id, roomId, text, url ?? null, now(), at ?? null]);
  // a scheduled launch fires on everyone's map when its countdown ends; a launch now fires straight away
  if (!at) await logEvent("launch", roomId, null, { text });
  else await logEvent("launch", roomId, null, { text, at, scheduled: true });
  return id;
}
