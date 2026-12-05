import { P, PLANE, SLAB, LEVEL, type Pt, mulberry32, hashStr, shade, mix } from "./iso";
import type { Prop, RoomSpec } from "../spec";
import { TEMPLATE } from "../spec";

/**
 * Turns a room spec into a flat list of shapes in room-local screen space
 * (origin = top vertex of the floor diamond). The React renderer and the
 * PNG template both consume this list, so every room shares one footprint,
 * one camera and one light.
 */

export type Shape =
  | {
      t: "poly";
      pts: Pt[];
      fill?: string;
      stroke?: string;
      sw?: number;
      hatch?: string;
      rough?: number;
      cls?: string;
      op?: number;
    }
  | { t: "line"; pts: Pt[]; stroke: string; sw?: number; rough?: number; cls?: string; op?: number; dash?: string }
  | { t: "ellipse"; cx: number; cy: number; rx: number; ry: number; fill?: string; stroke?: string; sw?: number; rough?: number; cls?: string; op?: number }
  | {
      t: "text";
      x: number;
      y: number;
      text: string;
      size: number;
      fill: string;
      m?: readonly [number, number, number, number];
      cls?: string;
      weight?: number;
      anchor?: "start" | "middle" | "end";
      op?: number;
    }
  | { t: "glow"; cx: number; cy: number; rx: number; ry: number; color: string; op?: number; cls?: string }
  | { t: "open"; cls: string; origin?: Pt }
  | { t: "close" };

export const INK = "#121A2B";
export const CHALK = "#EFE8D8";
export const SODIUM = "#F4B860";
export const PHOSPHOR = "#6FD3C2";
export const SLATE = "#4A566B";

const WALL_H = 62;

class Pen {
  out: Shape[] = [];
  rnd: () => number;
  constructor(seed: number) {
    this.rnd = mulberry32(seed);
  }
  push(s: Shape) {
    this.out.push(s);
  }
  open(cls: string, origin?: Pt) {
    this.out.push({ t: "open", cls, origin });
  }
  close() {
    this.out.push({ t: "close" });
  }
  poly(pts: Pt[], fill?: string, o: Partial<Extract<Shape, { t: "poly" }>> = {}) {
    this.out.push({ t: "poly", pts, fill, stroke: CHALK, ...o });
  }
  line(pts: Pt[], o: Partial<Extract<Shape, { t: "line" }>> = {}) {
    this.out.push({ t: "line", pts, stroke: CHALK, ...o });
  }
  /** Axis-aligned box in room cells. Draws only the three faces the camera sees. */
  box(u: number, v: number, du: number, dv: number, h: number, z: number, color: string, o: { hatch?: boolean; cls?: string; sw?: number; stroke?: string } = {}) {
    const z1 = z + h;
    const top: Pt[] = [P(u, v, z1), P(u + du, v, z1), P(u + du, v + dv, z1), P(u, v + dv, z1)];
    const left: Pt[] = [P(u, v + dv, z1), P(u + du, v + dv, z1), P(u + du, v + dv, z), P(u, v + dv, z)];
    const right: Pt[] = [P(u + du, v, z1), P(u + du, v + dv, z1), P(u + du, v + dv, z), P(u + du, v, z)];
    const stroke = o.stroke ?? CHALK;
    if (h > 0.5) {
      this.poly(left, shade(color, -0.12), { cls: o.cls, sw: o.sw, stroke });
      this.poly(right, shade(color, -0.38), { cls: o.cls, sw: o.sw, stroke, hatch: o.hatch === false ? undefined : shade(color, -0.6) });
    }
    this.poly(top, shade(color, 0.12), { cls: o.cls, sw: o.sw, stroke });
  }
  /** Upright cylinder centred on (cu, cv). */
  cyl(cu: number, cv: number, r: number, h: number, z: number, color: string, o: { cls?: string; hatch?: boolean } = {}) {
    const [cx, cy] = P(cu, cv, z);
    const rx = r * 45.25;
    const ry = r * 22.63;
    const body: Pt[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = (Math.PI * i) / 12;
      body.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    for (let i = 12; i >= 0; i--) {
      const a = (Math.PI * i) / 12;
      body.push([cx + Math.cos(a) * rx, cy - h + Math.sin(a) * ry]);
    }
    this.poly(body.reverse(), shade(color, -0.2), { cls: o.cls, hatch: o.hatch ? shade(color, -0.55) : undefined });
    this.push({ t: "ellipse", cx, cy: cy - h, rx, ry, fill: shade(color, 0.1), stroke: CHALK, cls: o.cls });
  }
  /** Text lying on a plane. */
  text(x: number, y: number, text: string, size: number, fill: string, m: readonly [number, number, number, number], o: Partial<Extract<Shape, { t: "text" }>> = {}) {
    this.out.push({ t: "text", x, y, text, size, fill, m, ...o });
  }
}

function onSurfaceZ(spec: RoomSpec, p: Prop): number {
  if (!["monitor", "laptop", "phone", "clock", "globe", "bottle"].includes(p.kind)) return 0;
  for (const s of spec.props) {
    if (s === p) continue;
    if (s.kind === "desk" && p.u >= s.u - 0.05 && p.u <= s.u + 1.45 && p.v >= s.v - 0.05 && p.v <= s.v + 0.85) return 25;
    if (s.kind === "counter" && p.u >= s.u - 0.05 && p.u <= s.u + 1.65 && p.v >= s.v - 0.05 && p.v <= s.v + 0.65) return 27;
  }
  return 0;
}

/* -------------------------------------------------------------------- */

export function drawFloor(pen: Pen, spec: RoomSpec, lift: number, accent: string) {
  const tone = spec.floor.tone;
  const T = SLAB + lift;
  // slab sides, with stripes marking each vote tile in a tower
  pen.poly([P(0, 4, 0), P(4, 4, 0), P(4, 4, -T), P(0, 4, -T)], shade(tone, -0.25), { cls: "slab" });
  pen.poly([P(4, 0, 0), P(4, 4, 0), P(4, 4, -T), P(4, 0, -T)], shade(tone, -0.5), { cls: "slab", hatch: shade(tone, -0.7) });
  for (let i = 0; i * LEVEL < lift; i++) {
    const z = -SLAB - i * LEVEL;
    pen.line([P(0, 4, z), P(4, 4, z), P(4, 0, z)], { stroke: accent, sw: 1.2, op: 0.7, cls: "tower-seam" });
  }
  pen.poly([P(0, 0), P(4, 0), P(4, 4), P(0, 4)], tone, { cls: "floor" });

  const lineOp = 0.22;
  const pat = spec.floor.pattern;
  const r = pen.rnd;
  if (pat === "boards") {
    for (let v = 0.5; v < 4; v += 0.5) pen.line([P(0, v), P(4, v)], { op: lineOp, sw: 0.8 });
    for (let i = 0; i < 10; i++) {
      const v = Math.floor(r() * 8) * 0.5;
      const u = 0.3 + r() * 3.4;
      pen.line([P(u, v), P(u, v + 0.5)], { op: lineOp, sw: 0.8 });
    }
  } else if (pat === "tiles" || pat === "checker") {
    for (let k = 1; k < 4; k++) {
      pen.line([P(k, 0), P(k, 4)], { op: lineOp, sw: 0.8 });
      pen.line([P(0, k), P(4, k)], { op: lineOp, sw: 0.8 });
    }
    if (pat === "checker")
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++)
          if ((a + b) % 2) pen.poly([P(a, b), P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)], shade(tone, -0.25), { stroke: "none", rough: 0 });
  } else if (pat === "carpet") {
    pen.poly([P(0.35, 0.35), P(3.65, 0.35), P(3.65, 3.65), P(0.35, 3.65)], shade(tone, 0.06), { op: 0.9, hatch: shade(tone, 0.2), sw: 0.8 });
  } else if (pat === "grass") {
    for (let i = 0; i < 26; i++) {
      const [x, y] = P(0.2 + r() * 3.6, 0.2 + r() * 3.6);
      pen.line([[x - 2, y], [x - 1, y - 4], [x, y], [x + 1.5, y - 5], [x + 2, y]], { op: 0.45, sw: 0.8, stroke: "#9FD38A", rough: 0 });
    }
  } else if (pat === "concrete") {
    pen.line([P(2, 0), P(2, 4)], { op: lineOp, sw: 0.8 });
    pen.line([P(0, 2), P(4, 2)], { op: lineOp, sw: 0.8 });
    for (let i = 0; i < 14; i++) {
      const [x, y] = P(0.2 + r() * 3.6, 0.2 + r() * 3.6);
      pen.push({ t: "ellipse", cx: x, cy: y, rx: 0.8, ry: 0.5, fill: CHALK, op: 0.25, rough: 0 });
    }
  } else if (pat === "terrazzo") {
    const chips = [accent, CHALK, SLATE, shade(tone, 0.4)];
    for (let i = 0; i < 40; i++) {
      const [x, y] = P(0.15 + r() * 3.7, 0.15 + r() * 3.7);
      pen.push({ t: "ellipse", cx: x, cy: y, rx: 1 + r() * 1.4, ry: 0.6 + r() * 0.6, fill: chips[i % 4], op: 0.45, rough: 0 });
    }
  }
}

function drawWalls(pen: Pen, spec: RoomSpec) {
  const w = spec.walls;
  const tone = w.tone;
  if (w.back === "left" || w.back === "both") {
    pen.poly([P(0, 0, 0), P(0, 4, 0), P(0, 4, WALL_H), P(0, 0, WALL_H)], shade(tone, -0.2), { cls: "wall", hatch: shade(tone, -0.45) });
    if (w.window) windowOn(pen, "left");
  }
  if (w.back === "right" || w.back === "both") {
    pen.poly([P(0, 0, 0), P(4, 0, 0), P(4, 0, WALL_H), P(0, 0, WALL_H)], tone, { cls: "wall" });
    if (w.window && w.back === "right") windowOn(pen, "right");
  }
}

function windowOn(pen: Pen, side: "left" | "right") {
  const pt = (a: number, z: number) => (side === "left" ? P(0, a, z) : P(a, 0, z));
  const a0 = 1.2;
  const a1 = 2.6;
  pen.poly([pt(a0, 50), pt(a1, 50), pt(a1, 26), pt(a0, 26)], "#1D2A4A", { sw: 1.2 });
  // a lit window: warm light from inside spills on the frame
  pen.poly([pt(a0 + 0.08, 48), pt(a1 - 0.08, 48), pt(a1 - 0.08, 28), pt(a0 + 0.08, 28)], SODIUM, { op: 0.22, stroke: "none", rough: 0, cls: "flicker-soft" });
  pen.line([pt((a0 + a1) / 2, 50), pt((a0 + a1) / 2, 26)], { sw: 1 });
  pen.line([pt(a0, 38), pt(a1, 38)], { sw: 1 });
}

function drawSign(pen: Pen, spec: RoomSpec, accent: string) {
  if (!spec.sign) return;
  const { text, style } = spec.sign;
  const len = Math.min(3.2, 0.55 + text.length * 0.2);
  const neon = style === "neon";
  const cls = neon ? "neon" + (spec.motion?.includes("onair") ? " onair" : "") : style === "marquee" ? "marquee" : "board";
  const wall = spec.walls.back;
  let pt: (a: number, z: number) => Pt;
  let m: readonly [number, number, number, number];
  let a0: number;
  if (wall === "right" || wall === "both") {
    a0 = 0.35;
    pt = (a, z) => P(a, 0, z);
    m = PLANE.alongU;
  } else if (wall === "left") {
    a0 = 4 - 0.35 - len;
    pt = (a, z) => P(0, a, z);
    m = PLANE.alongV;
  } else {
    // freestanding sign on two posts at the back corner
    a0 = 0.3;
    pt = (a, z) => P(a, 0.15, z);
    m = PLANE.alongU;
    pen.line([pt(a0 + 0.1, 0), pt(a0 + 0.1, 40)], { sw: 1.4 });
    pen.line([pt(a0 + len - 0.1, 0), pt(a0 + len - 0.1, 40)], { sw: 1.4 });
  }
  const zTop = 58;
  const zBot = 40;
  pen.open(cls);
  if (!neon) {
    pen.poly([pt(a0, zTop), pt(a0 + len, zTop), pt(a0 + len, zBot), pt(a0, zBot)], style === "marquee" ? "#2B2118" : shade(accent, -0.55), { sw: 1.3 });
    if (style === "marquee") {
      const n = Math.max(6, Math.round(len * 5));
      for (let i = 0; i <= n; i++) {
        const a = a0 + (len * i) / n;
        for (const z of [zTop, zBot]) {
          const [x, y] = pt(a, z);
          pen.push({ t: "ellipse", cx: x, cy: y, rx: 1.3, ry: 1.3, fill: SODIUM, rough: 0, cls: i % 2 ? "bulb" : "bulb alt" });
        }
      }
    }
  }
  const [tx, ty] = pt(a0 + len / 2, zBot + 5);
  pen.text(tx, ty, text, neon ? 11.5 : 10.5, neon ? accent : CHALK, m, { anchor: "middle", weight: neon ? 600 : 700, cls: neon ? "neon-text" : undefined });
  pen.close();
}

/* -------------------------------- props -------------------------------- */

const WOOD = "#7A5A44";
const METAL = "#56627A";
const DARK = "#26304A";

function screenFace(pen: Pen, u: number, v: number, du: number, z0: number, z1: number, cls = "screen") {
  pen.poly([P(u, v, z1), P(u + du, v, z1), P(u + du, v, z0), P(u, v, z0)], PHOSPHOR, { cls, sw: 0.8, op: 0.92 });
}

function drawProp(pen: Pen, spec: RoomSpec, p: Prop, accent: string, motion: Set<string>) {
  const { u, v } = p;
  const c = p.color;
  const z = onSurfaceZ(spec, p);
  switch (p.kind) {
    case "desk": {
      const col = c ?? WOOD;
      for (const [a, b] of [
        [0.05, 0.05],
        [1.27, 0.05],
        [0.05, 0.67],
        [1.27, 0.67],
      ])
        pen.box(u + a, v + b, 0.08, 0.08, 22, 0, shade(col, -0.2), { hatch: false });
      pen.box(u, v, 1.4, 0.8, 3, 22, col);
      break;
    }
    case "counter": {
      const col = c ?? "#3A3550";
      pen.box(u, v, 1.6, 0.6, 26, 0, col);
      pen.poly([P(u + 0.1, v + 0.6, 18), P(u + 1.5, v + 0.6, 18), P(u + 1.5, v + 0.6, 12), P(u + 0.1, v + 0.6, 12)], accent, { stroke: "none", rough: 0, op: 0.85 });
      break;
    }
    case "monitor": {
      pen.box(u + 0.25, v + 0.12, 0.1, 0.08, 6, z, METAL, { hatch: false });
      pen.box(u, v, 0.62, 0.08, 18, z + 5, DARK);
      screenFace(pen, u + 0.05, v + 0.08, 0.52, z + 7, z + 21);
      if (motion.has("signal")) {
        const pts: Pt[] = [];
        for (let i = 0; i <= 10; i++) pts.push(P(u + 0.08 + i * 0.046, v + 0.08, z + 14 + Math.sin(i * 1.4) * 3));
        pen.line(pts, { stroke: INK, sw: 1, rough: 0, cls: "signal-line" });
      }
      break;
    }
    case "laptop": {
      pen.box(u, v, 0.5, 0.36, 1.6, z, c ?? "#9AA6BD", { hatch: false });
      pen.box(u, v, 0.5, 0.04, 13, z + 1.6, DARK);
      screenFace(pen, u + 0.04, v + 0.04, 0.42, z + 3.5, z + 13.5);
      if (p.label) {
        const [x, y] = P(u + 0.25, v + 0.04, z + 6.5);
        pen.text(x, y, p.label, 5.5, INK, PLANE.alongU, { anchor: "middle", weight: 700 });
      }
      break;
    }
    case "camera": {
      const cu = u + 0.3;
      const cv = v + 0.3;
      const top = P(cu, cv, 30);
      for (const [a, b] of [
        [-0.28, -0.1],
        [0.2, -0.22],
        [0.05, 0.3],
      ])
        pen.line([top, P(cu + a, cv + b, 0)], { sw: 1.2 });
      const col = c ?? "#2C3550";
      pen.box(cu - 0.17, cv - 0.13, 0.34, 0.26, 12, 30, col);
      if (p.flip) pen.box(cu - 0.08, cv + 0.13, 0.16, 0.16, 7, 32.5, shade(col, -0.1), { hatch: false });
      else pen.box(cu + 0.17, cv - 0.08, 0.16, 0.16, 7, 32.5, shade(col, -0.1), { hatch: false });
      const [lx, ly] = P(cu - 0.1, cv - 0.13, 42);
      pen.push({ t: "ellipse", cx: lx, cy: ly - 1.5, rx: 1.6, ry: 1.6, fill: "#FF5A4E", rough: 0, cls: "tally" });
      break;
    }
    case "bigscreen": {
      pen.line([P(u + 0.2, v + 0.12, 0), P(u + 0.2, v + 0.12, 8)], { sw: 1.4 });
      pen.line([P(u + 1.4, v + 0.12, 0), P(u + 1.4, v + 0.12, 8)], { sw: 1.4 });
      pen.box(u, v, 1.6, 0.12, 40, 8, DARK);
      screenFace(pen, u + 0.08, v + 0.12, 1.44, 12, 44, "screen dim");
      const [cx, cy] = P(u + 0.8, v + 0.12, 28);
      pen.poly(
        [
          [cx - 5, cy - 9],
          [cx + 8, cy - 1],
          [cx - 5, cy + 7],
        ],
        SODIUM,
        { sw: 1, cls: motion.has("onair") ? "onair" : undefined },
      );
      break;
    }
    case "mic": {
      const cu = u + 0.2;
      const cv = v + 0.2;
      const [bx, by] = P(cu, cv, 0);
      pen.push({ t: "ellipse", cx: bx, cy: by, rx: 7, ry: 3.5, fill: METAL, stroke: CHALK });
      pen.line([P(cu, cv, 0), P(cu, cv, 30), P(cu + 0.15, cv - 0.15, 36)], { sw: 1.2 });
      const [hx, hy] = P(cu + 0.15, cv - 0.15, 38);
      pen.push({ t: "ellipse", cx: hx, cy: hy, rx: 3.6, ry: 5, fill: c ?? "#B9C2D3", stroke: CHALK });
      break;
    }
    case "plant": {
      pen.cyl(u + 0.25, v + 0.25, 0.17, 10, 0, c ?? "#8A5A44");
      leaves(pen, P(u + 0.25, v + 0.25, 10), 1, "#4E9A6E");
      break;
    }
    case "tree": {
      pen.cyl(u + 0.4, v + 0.4, 0.07, 22, 0, "#6B4A36");
      leaves(pen, P(u + 0.4, v + 0.4, 26), 2.1, c ?? "#3F7F5C");
      break;
    }
    case "bookshelf": {
      const col = c ?? "#5E4636";
      pen.box(u, v, 1.2, 0.35, 42, 0, col);
      for (let s = 0; s < 3; s++) {
        const z0 = 4 + s * 13;
        let a = u + 0.06;
        let i = 0;
        while (a < u + 1.1) {
          const w = 0.07 + ((s * 7 + i * 3) % 5) * 0.012;
          const hgt = 8 + ((s + i) % 3) * 1.5;
          const bc = [accent, CHALK, SLATE, "#C9785B", PHOSPHOR][(s + i) % 5];
          pen.poly([P(a, v + 0.35, z0 + hgt), P(a + w, v + 0.35, z0 + hgt), P(a + w, v + 0.35, z0), P(a, v + 0.35, z0)], bc, { stroke: "none", rough: 0, op: 0.8 });
          a += w + 0.02;
          i++;
        }
        pen.line([P(u, v + 0.35, z0 - 0.5), P(u + 1.2, v + 0.35, z0 - 0.5)], { sw: 0.8 });
      }
      break;
    }
    case "column": {
      const col = c ?? "#C9C1B0";
      pen.box(u, v, 0.6, 0.6, 5, 0, shade(col, -0.25));
      pen.cyl(u + 0.3, v + 0.3, 0.2, 46, 5, shade(col, -0.15));
      for (const k of [-0.1, 0, 0.1]) pen.line([P(u + 0.3 + k, v + 0.3 + 0.2, 6), P(u + 0.3 + k, v + 0.3 + 0.2, 50)], { sw: 0.6, op: 0.6 });
      pen.box(u - 0.02, v - 0.02, 0.64, 0.64, 5, 51, col);
      break;
    }
    case "dumbbells": {
      pen.box(u, v, 0.9, 0.5, 4, 10, METAL, { hatch: false });
      pen.box(u + 0.05, v + 0.05, 0.06, 0.4, 10, 0, METAL, { hatch: false });
      pen.box(u + 0.79, v + 0.05, 0.06, 0.4, 10, 0, METAL, { hatch: false });
      for (const a of [0.2, 0.45, 0.7]) {
        for (const b of [0.12, 0.38]) {
          const [x, y] = P(u + a, v + b, 17);
          pen.push({ t: "ellipse", cx: x, cy: y, rx: 3.2, ry: 3.2, fill: c ?? "#2B3346", stroke: CHALK, sw: 0.9 });
        }
      }
      break;
    }
    case "bottle": {
      pen.cyl(u + 0.15, v + 0.15, 0.08, 13, z, c ?? PHOSPHOR);
      pen.cyl(u + 0.15, v + 0.15, 0.05, 3, z + 13, CHALK);
      break;
    }
    case "rocket": {
      const col = c ?? "#DCE6FF";
      pen.box(u, v, 0.7, 0.7, 4, 0, METAL);
      const cu = u + 0.35;
      const cv = v + 0.35;
      // fins
      pen.poly([P(cu - 0.22, cv + 0.05, 8), P(cu - 0.42, cv + 0.25, 4), P(cu - 0.22, cv + 0.05, 20)], accent, { sw: 1 });
      pen.poly([P(cu + 0.05, cv + 0.22, 8), P(cu + 0.25, cv + 0.42, 4), P(cu + 0.05, cv + 0.22, 20)], accent, { sw: 1 });
      pen.cyl(cu, cv, 0.2, 40, 4, col);
      const [nx, ny] = P(cu, cv, 44);
      pen.poly(
        [
          [nx - 9, ny],
          [nx, ny - 20],
          [nx + 9, ny],
        ],
        accent,
        { sw: 1.1 },
      );
      const [wx, wy] = P(cu, cv + 0.2, 30);
      pen.push({ t: "ellipse", cx: wx - 2, cy: wy, rx: 3.4, ry: 3.6, fill: PHOSPHOR, stroke: CHALK, cls: "screen" });
      if (motion.has("steam")) {
        const [sx, sy] = P(cu, cv, 2);
        pen.open("steam");
        for (let i = 0; i < 4; i++)
          pen.push({ t: "ellipse", cx: sx + (i - 1.5) * 9, cy: sy + 2, rx: 6, ry: 4, fill: CHALK, op: 0.35, rough: 0, cls: `puff p${i}` });
        pen.close();
      }
      break;
    }
    case "phone": {
      const col = c ?? "#F2C06B";
      pen.box(u, v, 0.55, 0.45, 6, z, col);
      pen.box(u + 0.05, v + 0.05, 0.45, 0.14, 4, z + 6, shade(col, -0.15));
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 2; b++) {
          const [x, y] = P(u + 0.15 + a * 0.12, v + 0.26 + b * 0.1, z + 6);
          pen.push({ t: "ellipse", cx: x, cy: y, rx: 1, ry: 0.6, fill: INK, rough: 0 });
        }
      break;
    }
    case "clock": {
      const col = c ?? "#FF8A65";
      const [cx, cy] = P(u + 0.3, v + 0.2, z + 14);
      pen.push({ t: "ellipse", cx, cy, rx: 13, ry: 12, fill: col, stroke: CHALK, sw: 1.2 });
      pen.poly(
        [
          [cx - 4, cy - 12],
          [cx, cy - 17],
          [cx + 5, cy - 12],
        ],
        "#5FA36F",
        { sw: 0.9 },
      );
      pen.push({ t: "ellipse", cx: cx + 1, cy: cy + 1, rx: 7, ry: 6.5, fill: CHALK, stroke: "none", rough: 0, op: 0.9 });
      pen.open(motion.has("tick") ? "tick" : "still", [cx + 1, cy + 1]);
      pen.line([[cx + 1, cy + 1], [cx + 1, cy - 4]], { stroke: INK, sw: 1.3, rough: 0 });
      pen.close();
      pen.line([[cx + 1, cy + 1], [cx + 4, cy + 2]], { stroke: INK, sw: 1.3, rough: 0 });
      break;
    }
    case "easel": {
      const col = c ?? accent;
      pen.line([P(u + 0.1, v + 0.5, 0), P(u + 0.4, v + 0.3, 44)], { sw: 1.3 });
      pen.line([P(u + 0.7, v + 0.5, 0), P(u + 0.4, v + 0.3, 44)], { sw: 1.3 });
      pen.line([P(u + 0.4, v + 0.05, 0), P(u + 0.4, v + 0.3, 40)], { sw: 1.1 });
      pen.poly([P(u - 0.05, v + 0.42, 46), P(u + 0.85, v + 0.42, 46), P(u + 0.85, v + 0.42, 16), P(u - 0.05, v + 0.42, 16)], "#E9E2D2", { sw: 1.2 });
      pen.line([P(u + 0.05, v + 0.42, 26), P(u + 0.3, v + 0.42, 33), P(u + 0.5, v + 0.42, 27), P(u + 0.75, v + 0.42, 36)], { stroke: col, sw: 2 });
      pen.push({ t: "ellipse", ...centerOf(P(u + 0.62, v + 0.42, 40)), rx: 3, ry: 3, fill: col, rough: 0 });
      if (p.label) {
        const [x, y] = P(u + 0.4, v + 0.42, 19.5);
        pen.text(x, y, p.label, 6, INK, PLANE.alongU, { anchor: "middle", weight: 700 });
      }
      break;
    }
    case "sofa": {
      const col = c ?? accent;
      const base = shade(col, -0.35);
      pen.box(u, v, 1.4, 0.12, 22, 0, base);
      pen.box(u, v + 0.12, 0.14, 0.58, 15, 0, base);
      pen.box(u + 0.14, v + 0.12, 1.12, 0.58, 10, 0, shade(col, -0.2));
      pen.box(u + 1.26, v + 0.12, 0.14, 0.58, 15, 0, base);
      break;
    }
    case "rug": {
      const col = c ?? shade(accent, -0.35);
      pen.poly([P(u, v, 0.5), P(u + 1.6, v, 0.5), P(u + 1.6, v + 1.2, 0.5), P(u, v + 1.2, 0.5)], col, { sw: 1, hatch: shade(col, 0.25) });
      break;
    }
    case "server": {
      pen.box(u, v, 0.6, 0.6, 44, 0, c ?? "#232C42");
      for (let r = 0; r < 6; r++) {
        pen.line([P(u + 0.05, v + 0.6, 6 + r * 6.5), P(u + 0.55, v + 0.6, 6 + r * 6.5)], { sw: 0.6, op: 0.6 });
        const [x, y] = P(u + 0.45, v + 0.6, 9 + r * 6.5);
        pen.push({ t: "ellipse", cx: x, cy: y, rx: 1.1, ry: 1.1, fill: r % 3 === 0 ? SODIUM : PHOSPHOR, rough: 0, cls: `led d${r % 4}` });
      }
      break;
    }
    case "lamp": {
      const cu = u + 0.2;
      const cv = v + 0.2;
      pen.push({ t: "glow", ...centerOf(P(cu, cv, 0)), rx: 38, ry: 19, color: SODIUM, op: 0.32, cls: motion.has("flicker") ? "flicker" : undefined });
      const [bx, by] = P(cu, cv, 0);
      pen.push({ t: "ellipse", cx: bx, cy: by, rx: 5, ry: 2.5, fill: METAL, stroke: CHALK });
      pen.line([P(cu, cv, 0), P(cu, cv, 36)], { sw: 1.2 });
      const [tx, ty] = P(cu, cv, 36);
      pen.poly(
        [
          [tx - 5, ty - 8],
          [tx + 5, ty - 8],
          [tx + 8, ty + 1],
          [tx - 8, ty + 1],
        ],
        c ?? SODIUM,
        { sw: 1, cls: motion.has("flicker") ? "flicker" : undefined },
      );
      break;
    }
    case "crate": {
      const col = c ?? "#8C6A4C";
      pen.box(u, v, 0.6, 0.6, 18, 0, col);
      pen.line([P(u, v + 0.6, 18), P(u + 0.6, v + 0.6, 0)], { sw: 0.8, op: 0.7 });
      if (p.label) {
        const [x, y] = P(u + 0.3, v + 0.6, 7);
        pen.text(x, y, p.label, 5.5, CHALK, PLANE.alongU, { anchor: "middle", weight: 700 });
      }
      break;
    }
    case "bench": {
      const col = c ?? WOOD;
      pen.box(u + 0.05, v + 0.05, 0.08, 0.3, 10, 0, METAL, { hatch: false });
      pen.box(u + 1.07, v + 0.05, 0.08, 0.3, 10, 0, METAL, { hatch: false });
      pen.box(u, v, 1.2, 0.4, 3, 10, col);
      break;
    }
    case "chair": {
      const col = c ?? "#3C4762";
      for (const [a, b] of [
        [0.05, 0.05],
        [0.4, 0.05],
        [0.05, 0.4],
        [0.4, 0.4],
      ])
        pen.box(u + a, v + b, 0.05, 0.05, 12, 0, METAL, { hatch: false });
      pen.box(u, v, 0.5, 0.5, 3, 12, col);
      pen.box(u, v, 0.5, 0.07, 16, 15, col);
      break;
    }
    case "globe": {
      const [bx, by] = P(u + 0.25, v + 0.25, z);
      pen.push({ t: "ellipse", cx: bx, cy: by, rx: 6, ry: 3, fill: WOOD, stroke: CHALK });
      pen.line([P(u + 0.25, v + 0.25, z), P(u + 0.25, v + 0.25, z + 14)], { sw: 1.2 });
      const [gx, gy] = P(u + 0.25, v + 0.25, z + 24);
      pen.push({ t: "ellipse", cx: gx, cy: gy, rx: 10, ry: 10, fill: "#2F6A8A", stroke: CHALK, sw: 1.1 });
      pen.push({ t: "ellipse", cx: gx, cy: gy, rx: 4, ry: 10, stroke: CHALK, sw: 0.7, op: 0.7 });
      pen.line([[gx - 10, gy], [gx + 10, gy]], { sw: 0.7, op: 0.7 });
      pen.poly(
        [
          [gx - 5, gy - 4],
          [gx + 1, gy - 6],
          [gx + 3, gy - 1],
          [gx - 2, gy + 3],
        ],
        "#7FB37A",
        { stroke: "none", rough: 0, op: 0.8 },
      );
      break;
    }
    case "scroll": {
      const col = c ?? "#E3C28B";
      pen.box(u + 0.25, v + 0.15, 0.3, 0.2, 26, 0, WOOD);
      pen.poly([P(u, v, 28), P(u + 0.8, v, 28), P(u + 0.8, v + 0.5, 24), P(u, v + 0.5, 24)], col, { sw: 1.1 });
      for (let i = 0; i < 4; i++) pen.line([P(u + 0.12, v + 0.1 + i * 0.1, 27.4 - i * 0.8), P(u + 0.68, v + 0.1 + i * 0.1, 27.4 - i * 0.8)], { stroke: INK, sw: 0.6, op: 0.6, rough: 0 });
      break;
    }
  }
}

function centerOf([x, y]: Pt) {
  return { cx: x, cy: y };
}

function leaves(pen: Pen, [x, y]: Pt, s: number, col: string) {
  const r = pen.rnd;
  const blobs = Math.round(4 + s * 2);
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * Math.PI * 2 + r() * 0.5;
    const d = (3 + r() * 5) * s;
    pen.push({
      t: "ellipse",
      cx: x + Math.cos(a) * d,
      cy: y - 6 * s + Math.sin(a) * d * 0.7,
      rx: (6 + r() * 3) * s * 0.75,
      ry: (5 + r() * 2) * s * 0.7,
      fill: i % 2 ? col : shade(col, -0.2),
      stroke: CHALK,
      sw: 0.9,
    });
  }
}

function drawMainframe(pen: Pen, spec: RoomSpec, accent: string, motion: Set<string>) {
  const m = TEMPLATE.mainframe;
  const { u, v, du, dv, height: h } = m;
  pen.open("mainframe");
  pen.push({ t: "glow", ...centerOf(P(u + du / 2, v + dv + 0.4, 0)), rx: 34, ry: 15, color: PHOSPHOR, op: 0.28, cls: "mf-glow" });
  pen.box(u, v, du, dv, h, 0, "#2B3654", { sw: 1.4 });
  // a trim in the room's accent colour across the top
  pen.poly([P(u, v + dv, h - 3), P(u + du, v + dv, h - 3), P(u + du, v + dv, h - 6), P(u, v + dv, h - 6)], accent, { stroke: "none", rough: 0 });
  const s0 = u + 0.1;
  const s1 = u + du - 0.12;
  const zt = h - 10;
  const zb = 14;
  pen.poly([P(s0, v + dv, zt), P(s1, v + dv, zt), P(s1, v + dv, zb), P(s0, v + dv, zb)], PHOSPHOR, { cls: "screen mf-screen", sw: 1 });
  const S = (s: number, t: number): Pt => P(s0 + (s1 - s0) * s, v + dv, zt - (zt - zb) * t);
  const mode = spec.screen.mode;
  const ink = { stroke: INK, sw: 1.1, rough: 0 } as const;
  if (mode === "terminal") {
    const [x, y] = S(0.1, 0.3);
    pen.text(x, y, ">_", 7, INK, PLANE.alongU, { weight: 700, cls: "cursor" });
    pen.line([S(0.1, 0.5), S(0.7, 0.5)], { ...ink, op: 0.7 });
    pen.line([S(0.1, 0.65), S(0.5, 0.65)], { ...ink, op: 0.7 });
    if (spec.screen.text) {
      const [tx, ty] = S(0.1, 0.9);
      pen.text(tx, ty, spec.screen.text.slice(0, 10), 4.6, INK, PLANE.alongU, { weight: 700 });
    }
  } else if (mode === "play") {
    pen.poly([S(0.35, 0.3), S(0.7, 0.5), S(0.35, 0.7)], INK, { stroke: "none", rough: 0, cls: motion.has("onair") ? "onair" : undefined });
  } else if (mode === "chart") {
    [0.35, 0.55, 0.45, 0.75, 0.9].forEach((hgt, i) => {
      const s = 0.12 + i * 0.16;
      pen.poly([S(s, 0.9 - hgt * 0.7), S(s + 0.1, 0.9 - hgt * 0.7), S(s + 0.1, 0.9), S(s, 0.9)], INK, { stroke: "none", rough: 0, op: 0.85, cls: motion.has("pulse") ? `bar b${i}` : undefined });
    });
  } else if (mode === "wave") {
    const pts: Pt[] = [];
    for (let i = 0; i <= 24; i++) pts.push(S(0.06 + (i / 24) * 0.88, 0.5 + Math.sin(i * 0.9) * (0.08 + (i % 5) * 0.035)));
    pen.line(pts, { ...ink, cls: "signal-line" });
  } else if (mode === "clock") {
    const c = S(0.5, 0.5);
    pen.push({ t: "ellipse", cx: c[0], cy: c[1], rx: 8, ry: 8, stroke: INK, sw: 1.1, rough: 0 });
    pen.open(motion.has("tick") ? "tick" : "still", c);
    pen.line([c, [c[0], c[1] - 6]], ink);
    pen.close();
    pen.line([c, [c[0] + 4, c[1] + 2]], ink);
  } else {
    const [x, y] = S(0.5, 0.55);
    pen.text(x, y, (spec.screen.text ?? "hello").slice(0, 10), 6, INK, PLANE.alongU, { anchor: "middle", weight: 700 });
  }
  // status LEDs on the side
  for (let i = 0; i < 3; i++) {
    const [x, y] = P(u + du, v + 0.15 + i * 0.15, h - 9);
    pen.push({ t: "ellipse", cx: x, cy: y, rx: 1.1, ry: 1.1, fill: i === 0 ? SODIUM : PHOSPHOR, rough: 0, cls: `led d${i}` });
  }
  pen.close();
}

function depth(p: Prop) {
  if (p.kind === "rug") return -10;
  const [du, dv] = sizeOf(p);
  return p.u + du / 2 + p.v + dv / 2;
}

function sizeOf(p: Prop): [number, number] {
  const map: Partial<Record<Prop["kind"], [number, number]>> = {
    desk: [1.4, 0.8],
    counter: [1.6, 0.6],
    bigscreen: [1.6, 0.12],
    bookshelf: [1.2, 0.35],
    sofa: [1.4, 0.7],
    bench: [1.2, 0.4],
    dumbbells: [0.9, 0.5],
  };
  return map[p.kind] ?? [0.5, 0.5];
}

export type DrawOptions = { lift?: number; seed?: string };

export function drawRoom(spec: RoomSpec, opts: DrawOptions = {}): Shape[] {
  const pen = new Pen(hashStr(opts.seed ?? JSON.stringify(spec)));
  const accent = spec.accent ?? SODIUM;
  const motion = new Set(spec.motion ?? []);
  drawFloor(pen, spec, opts.lift ?? 0, accent);
  drawWalls(pen, spec);
  drawSign(pen, spec, accent);

  // Mainframe is part of the depth order like any prop.
  const mf = TEMPLATE.mainframe;
  const items: { d: number; draw: () => void }[] = spec.props.map((p) => ({
    d: depth(p) + (onSurfaceZ(spec, p) ? 0.3 : 0),
    draw: () => drawProp(pen, spec, p, accent, motion),
  }));
  items.push({ d: mf.u + mf.du / 2 + mf.v + mf.dv / 2, draw: () => drawMainframe(pen, spec, accent, motion) });
  items.sort((a, b) => a.d - b.d).forEach((i) => i.draw());

  if (motion.has("orbit")) {
    const [x, y] = P(2, 2, 70);
    pen.open("orbit", [x, y]);
    pen.push({ t: "ellipse", cx: x + 26, cy: y, rx: 2.2, ry: 2.2, fill: accent, rough: 0 });
    pen.push({ t: "ellipse", cx: x - 20, cy: y + 6, rx: 1.4, ry: 1.4, fill: CHALK, rough: 0 });
    pen.close();
  }
  return pen.out;
}

/** The empty footprint, used by the art sheet and the PNG template. */
export function drawFootprint(): Shape[] {
  const pen = new Pen(7);
  pen.poly([P(0, 4, 0), P(4, 4, 0), P(4, 4, -SLAB), P(0, 4, -SLAB)], shade("#1B2438", -0.25));
  pen.poly([P(4, 0, 0), P(4, 4, 0), P(4, 4, -SLAB), P(4, 0, -SLAB)], shade("#1B2438", -0.5), { hatch: shade("#1B2438", -0.7) });
  pen.poly([P(0, 0), P(4, 0), P(4, 4), P(0, 4)], "#1B2438");
  for (let k = 1; k < 4; k++) {
    pen.line([P(k, 0), P(k, 4)], { op: 0.25, dash: "3 4", rough: 0 });
    pen.line([P(0, k), P(4, k)], { op: 0.25, dash: "3 4", rough: 0 });
  }
  return pen.out;
}

export { mix };
