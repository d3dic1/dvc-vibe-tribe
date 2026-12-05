import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { MAINFRAME, PLAZA_CENTER, Walkable, roomPoint, towerHeight, CELL } from "./layout";

/**
 * The onboarding film: a run of camera moves over the real archipelago, each with a caption.
 * Every shot is built from the live map, so the film shows whichever rooms are actually there.
 */
export type Caption = { kicker: string; title: string; body: string };
export type Shot = {
  dur: number;
  caption: Caption;
  from: { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  to: { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  /** orbit shots swing around `look` instead of moving in a straight line */
  orbit?: { center: THREE.Vector3; radius: number; height: number; a0: number; a1: number };
  ease?: "inOut" | "out" | "linear";
  sfx?: "whoosh" | "arrive" | "bong";
  /** the visitor flies in by airship during this shot; it is framed on where they land */
  blimp?: boolean;
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function buildShots(rooms: PublicRoom[], walk: Walkable, player: THREE.Vector3, name: string | null, follow: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }): Shot[] {
  const L = V(PLAZA_CENTER[0], 0, PLAZA_CENTER[1]);
  const center = (r: PublicRoom) => V(r.gx * CELL, towerHeight(r.net), r.gy * CELL);
  const byNet = [...rooms].sort((a, b) => b.net - a.net);
  const tower = byNet[0];
  const showcase = rooms.find((r) => !r.hasImage && r.spec?.motion?.includes("onair")) ?? rooms.find((r) => !r.hasImage && r.spec) ?? rooms[0];
  const orbitRoom = rooms.find((r) => r.id !== showcase?.id && r.id !== tower?.id && !r.hasImage) ?? rooms[0];
  const plots = walk.openPlots().sort((a, b) => Math.hypot(a[0] - 0.5, a[1] - 0.5) - Math.hypot(b[0] - 0.5, b[1] - 0.5));
  const plot = plots[0] ?? [3, 0];

  const shots: Shot[] = [];

  // 1. sunrise: look into the dawn, then tilt down onto the islands
  shots.push({
    dur: 7.5,
    caption: { kicker: "DollarVibeClub presents", title: "Vibe Tribe", body: "An archipelago of makers, floating above the clouds." },
    from: { pos: L.clone().add(V(46, 9, 40)), look: L.clone().add(V(-220, 34, -170)), fov: 40 },
    to: { pos: L.clone().add(V(30, 17, 30)), look: L.clone().add(V(0, 0, 0)), fov: 34 },
    ease: "inOut",
    sfx: "bong",
  });

  // 2. rise up out of the cloud sea, past the underside of the plaza
  shots.push({
    dur: 5.5,
    caption: { kicker: "Tribe Center", title: "Everyone arrives here", body: "The plaza at the heart of the map. Every new island joins at its edges." },
    from: { pos: L.clone().add(V(20, -11, 24)), look: L.clone().add(V(0, -2.5, 0)), fov: 42 },
    to: { pos: L.clone().add(V(11, 7.5, 13)), look: L.clone().add(V(0, 0.8, 0)), fov: 36 },
    ease: "out",
    sfx: "whoosh",
  });

  // 3. push through the arch
  shots.push({
    dur: 5,
    caption: { kicker: "How it works", title: "One island per business", body: "Each island is a member's room, built by their own AI agent and approved by an admin." },
    from: { pos: L.clone().add(V(6.5, 1.5, 6.5)), look: L.clone().add(V(-6, 1.7, -6)), fov: 44 },
    to: { pos: L.clone().add(V(-1.6, 1.8, -1.6)), look: L.clone().add(V(-12, 1.2, -12)), fov: 48 },
    ease: "inOut",
    sfx: "whoosh",
  });

  // 4. swing around a room
  if (orbitRoom) {
    const c = center(orbitRoom).add(V(0, 0.6, 0));
    shots.push({
      dur: 6.5,
      caption: { kicker: orbitRoom.profile.name, title: "Walk over and look around", body: "Cross the rope bridges between islands. Every room has its own story, work and prices." },
      from: { pos: c, look: c, fov: 36 },
      to: { pos: c, look: c, fov: 34 },
      orbit: { center: c, radius: 8.5, height: 4.2, a0: -0.25, a1: 1.15 },
      ease: "linear",
    });
  }

  // 5. dolly into the mainframe screen
  if (showcase) {
    const [mx, mz] = roomPoint(showcase.gx, showcase.gy, MAINFRAME.u, MAINFRAME.v);
    const top = towerHeight(showcase.net);
    const screen = V(mx, top + 1.08, mz + 0.3);
    shots.push({
      dur: 5.5,
      caption: { kicker: showcase.profile.name, title: "Meet the owner at the mainframe", body: "Walk up to the glowing screen and press E, or click it, to open their full profile." },
      from: { pos: screen.clone().add(V(2.2, 1.3, 5.2)), look: screen.clone().add(V(0, -0.2, 0)), fov: 38 },
      to: { pos: screen.clone().add(V(0.45, 0.2, 1.7)), look: screen, fov: 34 },
      ease: "inOut",
      sfx: "whoosh",
    });
  }

  // 6. crane up a vote tower
  if (tower) {
    const c = center(tower);
    const h = towerHeight(tower.net);
    shots.push({
      dur: 5.5,
      caption: {
        kicker: tower.profile.name,
        title: "Votes raise islands",
        body: h > 0 ? "Every 10 net upvotes lifts an island one tier higher above the clouds." : "Every 10 net upvotes lifts an island one tier higher. Be the first to raise one.",
      },
      from: { pos: c.clone().add(V(6.5, -h - 3.5, 7.5)), look: c.clone().add(V(0, -h * 0.5 - 1, 0)), fov: 40 },
      to: { pos: c.clone().add(V(7.5, 3.5, 8.5)), look: c.clone().add(V(0, 0.6, 0)), fov: 36 },
      ease: "inOut",
      sfx: "whoosh",
    });
  }

  // 7. an open plot waiting
  const p = V(plot[0] * CELL, -0.4, plot[1] * CELL);
  shots.push({
    dur: 5,
    caption: { kicker: "Open plots", title: "Your island could land here", body: "Join as a member, connect your AI agent, and it builds your room for you." },
    from: { pos: p.clone().add(V(10, 7, 10)), look: p.clone(), fov: 38 },
    to: { pos: p.clone().add(V(6, 3.2, 6.5)), look: p.clone().add(V(0, 0.2, 0)), fov: 34 },
    ease: "inOut",
  });

  // 8. the visitor sails in by airship and hops off at the plaza
  const head = player.clone().add(V(0, 1, 0));
  shots.push({
    dur: 10.5,
    blimp: true,
    caption: {
      kicker: name ? `Welcome, ${name}` : "Welcome",
      title: "The islands are yours to explore",
      body: "WASD or tap to walk. Press V for first person. Drag to look around.",
    },
    from: { pos: head.clone().add(V(-4, 7, 17)), look: head.clone().add(V(0, 0.8, 0)), fov: 40 },
    to: follow,
    ease: "inOut",
  });

  return shots;
}

const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  linear: (t: number) => t,
};

export function sampleShot(s: Shot, t: number, pos: THREE.Vector3, look: THREE.Vector3): number {
  const e = ease[s.ease ?? "inOut"](Math.min(1, Math.max(0, t)));
  if (s.orbit) {
    const o = s.orbit;
    const a = o.a0 + (o.a1 - o.a0) * e;
    pos.set(o.center.x + Math.cos(a) * o.radius, o.center.y + o.height - e * 0.8, o.center.z + Math.sin(a) * o.radius);
    look.copy(o.center);
  } else {
    pos.lerpVectors(s.from.pos, s.to.pos, e);
    look.lerpVectors(s.from.look, s.to.look, e);
  }
  return s.from.fov + (s.to.fov - s.from.fov) * e;
}
