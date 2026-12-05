import { P, SLAB, type Pt, shade } from "./iso";
import { CHALK, SODIUM, type Shape } from "./room";

/** Tribe Center: a 2 x 2 plaza (8 x 8 room cells) with the arch at its heart. */
export function drawPlaza(): Shape[] {
  const out: Shape[] = [];
  const stone = "#2B261F";
  const poly = (pts: Pt[], fill?: string, o: Partial<Extract<Shape, { t: "poly" }>> = {}) =>
    out.push({ t: "poly", pts, fill, stroke: CHALK, ...o });
  const line = (pts: Pt[], o: Partial<Extract<Shape, { t: "line" }>> = {}) => out.push({ t: "line", pts, stroke: CHALK, ...o });

  poly([P(0, 8, 0), P(8, 8, 0), P(8, 8, -SLAB), P(0, 8, -SLAB)], shade(stone, -0.25));
  poly([P(8, 0, 0), P(8, 8, 0), P(8, 8, -SLAB), P(8, 0, -SLAB)], shade(stone, -0.5), { hatch: shade(stone, -0.7) });
  poly([P(0, 0), P(8, 0), P(8, 8), P(0, 8)], stone, { stroke: SODIUM, sw: 1.6 });

  // paving rings around the arch
  for (const r of [1.4, 2.6, 3.6]) {
    line([P(4 - r, 4 - r), P(4 + r, 4 - r), P(4 + r, 4 + r), P(4 - r, 4 + r), P(4 - r, 4 - r)], { stroke: SODIUM, op: 0.22, sw: 0.9 });
  }
  // seams between the four plaza tiles
  line([P(4, 0), P(4, 8)], { op: 0.18, sw: 0.8, dash: "4 5" });
  line([P(0, 4), P(8, 4)], { op: 0.18, sw: 0.8, dash: "4 5" });

  // light pooling under the arch
  const [cx, cy] = P(4, 4);
  out.push({ t: "glow", cx, cy: cy + 4, rx: 120, ry: 52, color: SODIUM, op: 0.22, cls: "arch-glow" });

  // street lamps at the four edges
  for (const [u, v] of [
    [0.9, 4],
    [4, 0.9],
    [7.1, 4],
    [4, 7.1],
  ] as Pt[]) {
    const [x, y] = P(u, v);
    out.push({ t: "glow", cx: x, cy: y, rx: 40, ry: 18, color: SODIUM, op: 0.28 });
    out.push({ t: "ellipse", cx: x, cy: y, rx: 4, ry: 2, fill: "#3A4256", stroke: CHALK });
    line([P(u, v, 0), P(u, v, 44)], { sw: 1.4 });
    const [lx, ly] = P(u, v, 44);
    out.push({ t: "poly", pts: [[lx - 4, ly - 9], [lx + 4, ly - 9], [lx + 5, ly], [lx - 5, ly]], fill: SODIUM, stroke: CHALK, sw: 1, cls: "lantern" });
  }

  // the arch: a frontal horseshoe with depth, the first landmark
  const arch = (dx: number, dy: number): Pt[] => {
    const pts: Pt[] = [];
    const W = 50;
    const w = 27;
    const H = 92;
    const base = cy + 6;
    pts.push([cx - W + dx, base + dy]);
    for (let i = 0; i <= 18; i++) {
      const a = Math.PI + (Math.PI * i) / 18;
      pts.push([cx + Math.cos(a) * W + dx, base - H + Math.sin(a) * W * 1.05 + dy]);
    }
    pts.push([cx + W + dx, base + dy]);
    pts.push([cx + w + dx, base + dy]);
    for (let i = 18; i >= 0; i--) {
      const a = Math.PI + (Math.PI * i) / 18;
      pts.push([cx + Math.cos(a) * w + dx, base - H + Math.sin(a) * w * 1.1 + dy]);
    }
    pts.push([cx - w + dx, base + dy]);
    return pts;
  };
  out.push({ t: "open", cls: "arch" });
  poly(arch(9, -5), "#3A2E1C", { stroke: SODIUM, sw: 1.2, op: 0.9 });
  poly(arch(0, 0), "#4A3920", { stroke: SODIUM, sw: 2.2, hatch: "#6B5330" });
  out.push({ t: "close" });

  // painted ground lettering
  const [tx, ty] = P(5.9, 6.6);
  out.push({ t: "text", x: tx, y: ty, text: "Tribe Center", size: 15, fill: SODIUM, m: [0.894, -0.447, 0.894, 0.447], anchor: "middle", weight: 600, op: 0.55, cls: "ground-type" });
  return out;
}
