import type { PublicRoom } from "@/lib/rooms";
import { PROP_CATALOG, type Prop } from "@/lib/spec";
import { MAINFRAME, PLAZA_CENTER, Walkable, clearEntrances, entrancesFor, mainframeStand, roomPoint } from "./layout";

/**
 * Things a villager can do in the world, read from the rooms themselves: sit on a sofa, browse a
 * shelf or a stall, tend a plant, read an island's mainframe, pick up a box and carry it to a shop.
 */

export type Activity = "sit" | "browse" | "tend" | "read" | "pickup" | "drop";

export type Spot = {
  activity: Activity;
  /** where to walk to */
  stand: [number, number];
  /** heading to face once there (0 faces +z) */
  face: number;
  /** for sitting: where the seat is, slid onto once arrived */
  seat?: [number, number];
  roomId?: string;
};

const SEATS = new Set(["sofa", "bench", "armchair", "chair", "stool"]);
const BROWSE = new Set(["bookshelf", "clothes", "fruit", "flowers", "books", "easel", "gacha", "fridge", "globe", "scroll", "desk", "server", "tv", "bigscreen", "register", "counter"]);
const TEND = new Set(["plant", "tree", "bush"]);
const PICKUP = new Set(["crate", "boxes"]);
const DROP = new Set(["counter", "register", "fruit", "flowers", "clothes"]);

const foot = (k: string) => PROP_CATALOG[k as keyof typeof PROP_CATALOG]?.footprint ?? ([0.5, 0.5] as [number, number]);

/** the same facing rule the island uses to place props: away from the nearer back wall */
function propRot(p: Prop) {
  let rot = p.u < p.v ? Math.PI / 2 : 0;
  if (p.flip) rot = rot === 0 ? Math.PI / 2 : 0;
  return rot;
}

export function spotsFor(rooms: PublicRoom[], walk: Walkable): Spot[] {
  const out: Spot[] = [];
  for (const r of rooms) {
    const spec = r.spec;
    if (spec && !r.hasImage) {
      for (const p of clearEntrances(spec.props, entrancesFor(walk, r.gx, r.gy), foot)) {
        const rot = propRot(p);
        const fx = Math.sin(rot),
          fz = Math.cos(rot);
        const [x, z] = roomPoint(r.gx, r.gy, p.u, p.v);
        const depth = foot(p.kind)[1];
        const front = (d: number): [number, number] => [x + fx * d, z + fz * d];
        if (SEATS.has(p.kind)) {
          // sit facing out of the seat; walk up to its front first
          out.push({ activity: "sit", stand: front(depth / 2 + 0.45), face: rot, seat: front(0.05), roomId: r.id });
        } else if (TEND.has(p.kind)) {
          out.push({ activity: "tend", stand: front(foot(p.kind)[1] / 2 + 0.35), face: rot + Math.PI, roomId: r.id });
        } else if (PICKUP.has(p.kind)) {
          out.push({ activity: "pickup", stand: front(depth / 2 + 0.4), face: rot + Math.PI, roomId: r.id });
        }
        if (BROWSE.has(p.kind)) out.push({ activity: "browse", stand: front(depth / 2 + 0.45), face: rot + Math.PI, roomId: r.id });
        if (DROP.has(p.kind)) out.push({ activity: "drop", stand: front(depth / 2 + 0.45), face: rot + Math.PI, roomId: r.id });
      }
    }
    // everyone likes to read the mainframes
    const stand = mainframeStand(r.gx, r.gy);
    const [mx, mz] = roomPoint(r.gx, r.gy, MAINFRAME.u, MAINFRAME.v);
    out.push({ activity: "read", stand, face: Math.atan2(mx - stand[0], mz - stand[1]), roomId: r.id });
  }
  // two seats on each plaza bench; the plaza turns the models a half turn, so they face -x -z
  for (const [bx, bz] of [
    [2.2, -1.2],
    [-1.2, 2.2],
  ]) {
    const h = (Math.PI * 5) / 4;
    const [fx, fz] = [Math.sin(h), Math.cos(h)];
    for (const side of [-0.32, 0.32]) {
      const x = PLAZA_CENTER[0] + bx + Math.cos(h) * side,
        z = PLAZA_CENTER[1] + bz - Math.sin(h) * side;
      out.push({ activity: "sit", stand: [x + fx * 0.7, z + fz * 0.7], face: h, seat: [x + fx * 0.06, z + fz * 0.06] });
    }
  }
  // the plaza fruit stall always takes deliveries
  out.push({ activity: "drop", stand: [PLAZA_CENTER[0] - 1.7, PLAZA_CENTER[1] + 3.25], face: 0 });
  return out.filter((s) => walk.heightAt(s.stand[0], s.stand[1]) !== null);
}

/** plaza meetings: whoever is free first waits, the next one to come by joins for a chat */
export const meet = { waiting: null as null | { id: number; at: [number, number]; until: number } };
