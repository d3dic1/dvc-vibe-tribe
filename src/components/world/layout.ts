/**
 * Cloud Archipelago layout. Every room is a 4 x 4 floating island on a square grid.
 * Neighbouring islands are joined by rope bridges, the four centre cells are the
 * Tribe Center plaza, and a room's vote tower lifts its island one tier per 10 net votes.
 */

export const CELL = 6; // distance between island centres
export const HALF = 2.3; // half the island width (4 x 4 room plus a grass rim)
export const TIER = 1.15; // height of one vote-tower tier
export const BRIDGE_W = 1.15;

export const towerTiles = (net: number) => 1 + Math.max(0, Math.floor(net / 10));
export const towerHeight = (net: number) => (towerTiles(net) - 1) * TIER;

export const isPlaza = (gx: number, gy: number) => (gx === 0 || gx === 1) && (gy === 0 || gy === 1);
export const PLAZA_CENTER: [number, number] = [CELL / 2, CELL / 2];
export const PLAZA_HALF = CELL / 2 + HALF;

export const cellCenter = (gx: number, gy: number): [number, number] => [gx * CELL, gy * CELL];
/** room-local (u, v) in 0..4 to world x, z */
export const roomPoint = (gx: number, gy: number, u: number, v: number): [number, number] => [gx * CELL + u - 2, gy * CELL + v - 2];

/** The mainframe stands on the back wall at the same spot in every room. */
export const MAINFRAME = { u: 3.25, v: 0.42 };
export const mainframeStand = (gx: number, gy: number): [number, number] => roomPoint(gx, gy, MAINFRAME.u, MAINFRAME.v + 1.05);

export type Cell = { key: string; gx: number; gy: number; top: number; plaza: boolean; roomId?: string };
export type Obstacle = { x: number; z: number; r: number };

const key = (gx: number, gy: number) => `${gx},${gy}`;

export class Walkable {
  cells = new Map<string, Cell>();
  obstacles: Obstacle[] = [];

  constructor(rooms: { id: string; gx: number; gy: number; net: number }[]) {
    for (const [gx, gy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ])
      this.cells.set(key(gx, gy), { key: key(gx, gy), gx, gy, top: 0, plaza: true });
    for (const r of rooms) this.cells.set(key(r.gx, r.gy), { key: key(r.gx, r.gy), gx: r.gx, gy: r.gy, top: towerHeight(r.net), plaza: false, roomId: r.id });
  }

  get(gx: number, gy: number) {
    return this.cells.get(key(gx, gy));
  }

  neighbours(c: Cell) {
    const out: Cell[] = [];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const n = this.get(c.gx + dx, c.gy + dy);
      if (n) out.push(n);
    }
    return out;
  }

  /** every pair of side-by-side islands that is not inside the plaza gets a bridge */
  bridges() {
    const out: { a: Cell; b: Cell }[] = [];
    for (const c of this.cells.values()) {
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const n = this.get(c.gx + dx, c.gy + dy);
        if (n && !(c.plaza && n.plaza)) out.push({ a: c, b: n });
      }
    }
    return out;
  }

  /** ground height at a point, or null over the open sky */
  heightAt(x: number, z: number): number | null {
    if (x >= -HALF && x <= CELL + HALF && z >= -HALF && z <= CELL + HALF) return 0;
    const gx = Math.round(x / CELL);
    const gy = Math.round(z / CELL);
    const c = this.get(gx, gy);
    const dx = x - gx * CELL;
    const dz = z - gy * CELL;
    if (c && Math.abs(dx) <= HALF && Math.abs(dz) <= HALF) return c.top;
    // on a bridge?
    const fx = Math.floor(x / CELL);
    const fz = Math.floor(z / CELL);
    if (Math.abs(dz) <= BRIDGE_W / 2) {
      const a = this.get(fx, gy);
      const b = this.get(fx + 1, gy);
      if (a && b && !(a.plaza && b.plaza)) {
        const t = (x - (fx * CELL + HALF)) / (CELL - 2 * HALF);
        if (t >= 0 && t <= 1) return a.top + (b.top - a.top) * t;
      }
    }
    if (Math.abs(dx) <= BRIDGE_W / 2) {
      const a = this.get(gx, fz);
      const b = this.get(gx, fz + 1);
      if (a && b && !(a.plaza && b.plaza)) {
        const t = (z - (fz * CELL + HALF)) / (CELL - 2 * HALF);
        if (t >= 0 && t <= 1) return a.top + (b.top - a.top) * t;
      }
    }
    return null;
  }

  cellAt(x: number, z: number): Cell | null {
    const gx = Math.round(x / CELL);
    const gy = Math.round(z / CELL);
    return this.get(gx, gy) ?? null;
  }

  /** the room island you are standing on (not the plaza or a bridge) */
  roomAt(x: number, z: number): string | null {
    const gx = Math.round(x / CELL);
    const gy = Math.round(z / CELL);
    const c = this.get(gx, gy);
    if (!c || c.plaza) return null;
    return Math.abs(x - gx * CELL) <= HALF && Math.abs(z - gy * CELL) <= HALF ? (c.roomId ?? null) : null;
  }

  /** push a point out of furniture */
  collide(x: number, z: number, radius = 0.28): [number, number] {
    for (const o of this.obstacles) {
      const dx = x - o.x;
      const dz = z - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.r + radius;
      if (d < min && d > 1e-4) {
        x = o.x + (dx / d) * min;
        z = o.z + (dz / d) * min;
      }
    }
    return [x, z];
  }

  /** island-to-island route: walk to each bridge head, cross, and finish at the target */
  path(from: [number, number], to: [number, number]): [number, number][] {
    const start = this.cellAt(...from) ?? this.nearestCell(from);
    const goal = this.cellAt(...to) ?? this.nearestCell(to);
    if (!start || !goal) return [to];
    if (start.key === goal.key) return [to];
    const prev = new Map<string, Cell | null>([[start.key, null]]);
    const queue = [start];
    while (queue.length) {
      const c = queue.shift()!;
      if (c.key === goal.key) break;
      for (const n of this.neighbours(c)) {
        if (prev.has(n.key)) continue;
        prev.set(n.key, c);
        queue.push(n);
      }
    }
    if (!prev.has(goal.key)) return [to];
    const chain: Cell[] = [];
    for (let c: Cell | null = goal; c; c = prev.get(c.key) ?? null) chain.unshift(c);
    const pts: [number, number][] = [];
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      if (a.plaza && b.plaza) continue;
      const dx = b.gx - a.gx;
      const dy = b.gy - a.gy;
      const [ax, az] = cellCenter(a.gx, a.gy);
      const [bx, bz] = cellCenter(b.gx, b.gy);
      pts.push([ax + dx * (HALF - 0.45), az + dy * (HALF - 0.45)]);
      pts.push([bx - dx * (HALF - 0.45), bz - dy * (HALF - 0.45)]);
    }
    pts.push(to);
    return pts;
  }

  nearestCell([x, z]: [number, number]) {
    let best: Cell | null = null;
    let bd = Infinity;
    for (const c of this.cells.values()) {
      const d = Math.hypot(c.gx * CELL - x, c.gy * CELL - z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /** free cells next to the archipelago where a new island can land */
  openPlots() {
    const out = new Map<string, [number, number]>();
    for (const c of this.cells.values()) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const k = key(c.gx + dx, c.gy + dy);
        if (!this.cells.has(k)) out.set(k, [c.gx + dx, c.gy + dy]);
      }
    }
    return [...out.values()];
  }

  bounds() {
    let minX = -HALF,
      maxX = CELL + HALF,
      minZ = -HALF,
      maxZ = CELL + HALF;
    for (const c of this.cells.values()) {
      minX = Math.min(minX, c.gx * CELL - HALF);
      maxX = Math.max(maxX, c.gx * CELL + HALF);
      minZ = Math.min(minZ, c.gy * CELL - HALF);
      maxZ = Math.max(maxZ, c.gy * CELL + HALF);
    }
    return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, r: Math.hypot(maxX - minX, maxZ - minZ) / 2 };
  }
}

/** small deterministic random */
export function rng(seed: string | number) {
  let a = typeof seed === "number" ? seed : [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the cast: Quaternius's Ultimate Animated Character Pack (CC0), one id per outfit */
export const AVATARS = [
  "casual-f",
  "casual-m",
  "street-f",
  "street-m",
  "sporty-f",
  "sporty-m",
  "suit-f",
  "suit-m",
  "chef-f",
  "chef-m",
  "doctor-f",
  "doctor-m",
  "builder-f",
  "builder-m",
  "classy-f",
  "bald-m",
] as const;
export const DEFAULT_AVATAR = "casual-f";
/** any id from an older version (or another client) falls back to a real character */
export const safeAvatar = (a: string | null | undefined) => (a && (AVATARS as readonly string[]).includes(a) ? a : DEFAULT_AVATAR);

/* ---------- entrances: where a bridge lands, the way in stays clear ---------- */

/** which edges of a room have a bridge: n = v 0, s = v 4, w = u 0, e = u 4 */
export type Entrances = { n: boolean; s: boolean; w: boolean; e: boolean };
export function entrancesFor(w: Walkable, gx: number, gy: number): Entrances {
  return { n: Boolean(w.get(gx, gy - 1)), s: Boolean(w.get(gx, gy + 1)), w: Boolean(w.get(gx - 1, gy)), e: Boolean(w.get(gx + 1, gy)) };
}

const LANE = 0.8; // half width of the clear lane, centred on the edge
const DEPTH = 1.3; // how far into the room the lane runs
const ON_TOP = new Set(["monitor", "laptop", "coffee", "radio", "books", "phone", "bottle"]);
const TABLES = new Set(["desk", "table", "counter"]);

/**
 * Slide furniture that stands in a bridge's landing sideways, out of the lane, keeping
 * things that sit on a desk with their desk. Owners place props freely; this only moves
 * what would block the way in.
 */
export function clearEntrances<P extends { kind: string; u: number; v: number }>(props: P[], ent: Entrances, footprint: (k: string) => [number, number]): P[] {
  const half = (p: P) => Math.max(...footprint(p.kind)) / 2;
  const shift = (p: P): [number, number] => {
    let du = 0,
      dv = 0;
    const h = half(p);
    const across = (c: number) => {
      const side = c < 2 ? -1 : 1;
      const want = 2 + side * (LANE + h);
      const moved = side < 0 ? Math.min(c, want) : Math.max(c, want);
      return Math.min(3.8, Math.max(0.2, moved)) - c;
    };
    const inLane = (c: number) => Math.abs(c - 2) < LANE + h;
    if (ent.n && p.v - h < DEPTH && inLane(p.u)) du = across(p.u);
    else if (ent.s && p.v + h > 4 - DEPTH && inLane(p.u)) du = across(p.u);
    if (ent.w && p.u + du - h < DEPTH && inLane(p.v)) dv = across(p.v);
    else if (ent.e && p.u + du + h > 4 - DEPTH && inLane(p.v)) dv = across(p.v);
    return [du, dv];
  };
  const tables = props.filter((p) => TABLES.has(p.kind)).map((p) => ({ p, d: shift(p) }));
  return props.map((p) => {
    if (p.kind === "rug") return p;
    let d = shift(p);
    if (ON_TOP.has(p.kind)) {
      const t = tables.find((t) => Math.hypot(t.p.u - p.u, t.p.v - p.v) < 0.75);
      if (t) d = t.d;
    }
    return d[0] || d[1] ? { ...p, u: p.u + d[0], v: p.v + d[1] } : p;
  });
}
