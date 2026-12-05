/** Isometric projection shared by the map, the room renderer, the PDF art sheet and PNG template. */

export const TILE_W = 256;
export const TILE_H = 128;
export const HX = TILE_W / 8; // 32 px per room cell along x
export const HY = TILE_H / 8; // 16 px per room cell along y
export const SLAB = 14; // floor slab thickness
export const LEVEL = 26; // height of one vote tile in a tower

export type Pt = [number, number];

/** Room-local cell (u, v) at height z -> screen point relative to the tile's top vertex. */
export const P = (u: number, v: number, z = 0): Pt => [(u - v) * HX, (u + v) * HY - z];

/** Grid cell -> world position of the tile's top vertex. */
export const cellToWorld = (gx: number, gy: number): Pt => [(gx - gy) * (TILE_W / 2), (gx + gy) * (TILE_H / 2)];

/** Centre of a tile's floor in world coordinates. */
export const tileCenter = (gx: number, gy: number): Pt => {
  const [x, y] = cellToWorld(gx, gy);
  return [x, y + TILE_H / 2];
};

/** Text matrices for writing on the three iso planes. */
export const PLANE = {
  /** wall that runs along u (back-right wall, faces lower-left) */
  alongU: [0.894, 0.447, 0, 1] as const,
  /** wall that runs along v (back-left wall, faces lower-right); text reads left -> right */
  alongV: [0.894, -0.447, 0, 1] as const,
  /** lying on the ground */
  ground: [0.894, 0.447, -0.894, 0.447] as const,
};

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ---------- colour helpers ---------- */

function toRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");

export function shade(hex: string, amt: number) {
  const [r, g, b] = toRgb(hex);
  if (amt >= 0) return toHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
  return toHex(r * (1 + amt), g * (1 + amt), b * (1 + amt));
}

export function mix(a: string, b: string, t: number) {
  const A = toRgb(a);
  const B = toRgb(b);
  return toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}
