"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { atmo } from "./fx";

/**
 * How a visitor arrives: a little striped airship carries their character in over the cloud sea,
 * drifts down beside the plaza fountain and lets them hop off, then hums away into the sky.
 * The group's origin is the gondola floor, so the rider stands at the group's position.
 */

/* ---------- the flight ---------- */

export type Arrival = {
  t: number;
  /** seconds of flying before the hop */
  dur: number;
  /** false while it waits for the world to show (the veil, the character picker) */
  going: boolean;
  /** where the rider lands */
  to: THREE.Vector3;
  from: THREE.Vector3;
  ctrl: THREE.Vector3;
  /** where the gondola hovers while the rider hops off */
  dock: THREE.Vector3;
  /** heading the airship holds at the dock, and the way it leaves */
  dockHeading: number;
  hopped: boolean;
  landed: boolean;
};

export const HOP = 0.75;
export const LEAVE = 6;

/** a route that comes in from the left of the default view, curling down to the plaza */
export function makeArrival(to: THREE.Vector3, yaw: number, dur: number): Arrival {
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const away = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); // from the camera into the scene
  // the gondola hovers a step behind the landing spot, so the rider hops towards the camera
  const dock = to.clone().addScaledVector(away, 1.15).add(new THREE.Vector3(0, 0.62, 0));
  const from = dock.clone().addScaledVector(right, -40).addScaledVector(away, 16).add(new THREE.Vector3(0, 13, 0));
  const ctrl = dock.clone().addScaledVector(right, -13).addScaledVector(away, -2).add(new THREE.Vector3(0, 3, 0));
  const tan = dock.clone().sub(ctrl);
  return { t: 0, dur, going: false, to: to.clone(), from, ctrl, dock, dockHeading: Math.atan2(tan.x, tan.z), hopped: false, landed: false };
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
function bezier(a: Arrival, s: number, out: THREE.Vector3) {
  const k = 1 - s;
  out.set(0, 0, 0).addScaledVector(a.from, k * k).addScaledVector(a.ctrl, 2 * k * s).addScaledVector(a.dock, s * s);
  return out;
}

/** where the airship is and which way it points, t seconds into the arrival */
export function airshipAt(a: Arrival, t: number, out: THREE.Vector3): number {
  if (t <= a.dur) {
    const u = Math.max(0, t / a.dur);
    // brisk at first, settling gently into the dock
    const s = 1 - Math.pow(1 - u, 2.2);
    bezier(a, s, out);
    // keep it high until the last stretch, so it clears the islands on the way in
    const lift = Math.pow(1 - s, 0.5) * 2.2 * (1 - s);
    out.y += lift;
    bezier(a, Math.min(1, s + 0.02), tmpA);
    bezier(a, Math.max(0, s - 0.02), tmpB);
    const h = Math.atan2(tmpA.x - tmpB.x, tmpA.z - tmpB.z);
    out.y += Math.sin(t * 1.6) * 0.06 * (1 - s);
    return s > 0.985 ? a.dockHeading : h;
  }
  // hover for the hop, then climb away along the way it was going
  const w = t - a.dur - HOP * 0.6;
  out.copy(a.dock);
  out.y += Math.sin(t * 1.6) * 0.04;
  if (w > 0) {
    const e = w * w;
    out.x += Math.sin(a.dockHeading) * e * 1.1;
    out.z += Math.cos(a.dockHeading) * e * 1.1;
    out.y += e * 0.55 + w * 0.4;
  }
  return a.dockHeading;
}

/** the rider: in the gondola, mid-hop, or on the ground */
export function riderAt(a: Arrival, t: number, ship: THREE.Vector3, out: THREE.Vector3): "ride" | "hop" | "down" {
  if (t <= a.dur) {
    out.copy(ship);
    return "ride";
  }
  const h = (t - a.dur) / HOP;
  if (h >= 1) {
    out.copy(a.to);
    return "down";
  }
  const s = h * h * (3 - 2 * h);
  out.lerpVectors(a.dock, a.to, s);
  out.y += Math.sin(Math.PI * h) * 0.75;
  return "hop";
}

/** 0..1 size: shrinks away once it is high and far */
export function airshipScale(a: Arrival, t: number) {
  return Math.max(0, Math.min(1, (a.dur + LEAVE - t) / 1.6));
}

/* ---------- the model ---------- */

function envelopeTexture() {
  const W = 256,
    H = 128;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  // panels run nose to tail (u goes round, v goes along)
  const cols = ["#FFF4E6", "#C9B6F2", "#FFF4E6", "#FFC2A8"];
  const n = 12;
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[i % cols.length];
    g.fillRect((i * W) / n, 0, W / n + 1, H);
  }
  // a belly band and stitched seams
  g.fillStyle = "#7C6BC4";
  g.fillRect(0, H * 0.47, W, H * 0.06);
  g.strokeStyle = "rgba(60,40,100,0.18)";
  g.lineWidth = 1;
  for (let i = 0; i <= n; i++) {
    g.beginPath();
    g.moveTo((i * W) / n, 0);
    g.lineTo((i * W) / n, H);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function Airship({ scale, ship, heading }: { scale: React.RefObject<number>; ship: React.RefObject<THREE.Vector3>; heading: React.RefObject<number> }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const prop = useRef<THREE.Group>(null);
  const flag = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.MeshBasicMaterial>(null);
  const mats = useMemo(() => {
    const tex = envelopeTexture();
    return {
      env: new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: "#FFC890", emissiveIntensity: 0, roughness: 0.7 }),
      wood: new THREE.MeshStandardMaterial({ color: "#C08A5C", roughness: 0.95 }),
      trim: new THREE.MeshStandardMaterial({ color: "#7C6BC4", roughness: 0.8 }),
      fin: new THREE.MeshStandardMaterial({ color: "#FFC2A8", roughness: 0.8, side: THREE.DoubleSide }),
      rope: new THREE.MeshBasicMaterial({ color: "#5E4C7A" }),
      brass: new THREE.MeshStandardMaterial({ color: "#E8C46A", roughness: 0.4, metalness: 0.5 }),
      flag: new THREE.MeshStandardMaterial({ color: "#FF8FA3", roughness: 0.9, side: THREE.DoubleSide }),
    };
  }, []);
  const last = useRef(0);
  useFrame(({ clock }, dt) => {
    const g = group.current;
    if (!g) return;
    const s = scale.current ?? 0;
    g.visible = s > 0.01;
    if (!g.visible) return;
    g.scale.setScalar(Math.max(0.001, s));
    if (ship.current) g.position.copy(ship.current);
    // bank into turns a little
    const h = heading.current ?? 0;
    let turn = h - last.current;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    last.current = h;
    g.rotation.y = h;
    const t = clock.elapsedTime;
    if (body.current) {
      body.current.rotation.z += (THREE.MathUtils.clamp(-turn / Math.max(dt, 1e-3) * 0.35, -0.25, 0.25) - body.current.rotation.z) * Math.min(1, dt * 3);
      body.current.rotation.x = Math.sin(t * 0.9) * 0.03;
    }
    if (prop.current) prop.current.rotation.z += dt * 18;
    if (flag.current) flag.current.rotation.y = Math.sin(t * 6) * 0.25;
    mats.env.emissiveIntensity = atmo.night * 0.35;
    if (lamp.current) lamp.current.opacity = 0.35 + atmo.night * 0.6;
  });

  // the gondola: a little open boat the rider stands in
  const G = { w: 0.86, l: 1.3, h: 0.42 };
  const ENV_Y = 2.55;
  const ropes: [number, number][] = [
    [0.4, 0.55],
    [-0.4, 0.55],
    [0.4, -0.55],
    [-0.4, -0.55],
  ];
  return (
    <group ref={group} visible={false}>
      <group ref={body}>
        {/* gondola floor and sides */}
        <mesh material={mats.wood} position={[0, -0.03, 0]} castShadow>
          <boxGeometry args={[G.w, 0.06, G.l]} />
        </mesh>
        {[-1, 1].map((sx) => (
          <mesh key={`s${sx}`} material={mats.wood} position={[(sx * G.w) / 2, G.h / 2, 0]} castShadow>
            <boxGeometry args={[0.05, G.h, G.l]} />
          </mesh>
        ))}
        {[-1, 1].map((sz) => (
          <mesh key={`e${sz}`} material={mats.wood} position={[0, G.h / 2, (sz * G.l) / 2]} castShadow>
            <boxGeometry args={[G.w, G.h, 0.05]} />
          </mesh>
        ))}
        {/* a painted rail round the top, and a rounded keel below */}
        {[-1, 1].map((sx) => (
          <mesh key={`r${sx}`} material={mats.trim} position={[(sx * G.w) / 2, G.h + 0.02, 0]}>
            <boxGeometry args={[0.09, 0.05, G.l + 0.06]} />
          </mesh>
        ))}
        {[-1, 1].map((sz) => (
          <mesh key={`q${sz}`} material={mats.trim} position={[0, G.h + 0.02, (sz * G.l) / 2]}>
            <boxGeometry args={[G.w + 0.06, 0.05, 0.09]} />
          </mesh>
        ))}
        <mesh material={mats.wood} position={[0, -0.12, 0]} scale={[G.w * 0.5, 0.14, G.l * 0.52]}>
          <sphereGeometry args={[1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        </mesh>
        {/* a lantern at the bow */}
        <mesh material={mats.brass} position={[0, G.h + 0.12, G.l / 2 + 0.02]}>
          <cylinderGeometry args={[0.05, 0.06, 0.14, 8]} />
        </mesh>
        <mesh position={[0, G.h + 0.12, G.l / 2 + 0.02]}>
          <sphereGeometry args={[0.065, 10, 8]} />
          <meshBasicMaterial ref={lamp} color="#FFD27A" transparent opacity={0.5} toneMapped={false} />
        </mesh>
        {/* ropes up to the envelope */}
        {ropes.map(([x, z], i) => {
          const from = new THREE.Vector3((x * G.w) / 0.8, G.h, (z * G.l) / 1.1);
          const to = new THREE.Vector3(x * 1.2, ENV_Y - 0.95, z * 2.2);
          const mid = from.clone().add(to).multiplyScalar(0.5);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
          return (
            <mesh key={i} material={mats.rope} position={mid} quaternion={q}>
              <cylinderGeometry args={[0.013, 0.013, from.distanceTo(to), 4]} />
            </mesh>
          );
        })}
        {/* the envelope: a long striped balloon, nose forward (+z) */}
        <group position={[0, ENV_Y, 0]}>
          <mesh material={mats.env} rotation-x={Math.PI / 2} scale={[1.12, 2.7, 1.05]} castShadow>
            <sphereGeometry args={[1, 24, 16]} />
          </mesh>
          {/* nose cap */}
          <mesh material={mats.brass} position={[0, 0, 2.68]}>
            <sphereGeometry args={[0.12, 10, 8]} />
          </mesh>
          {/* four tail fins */}
          {[0, 1, 2, 3].map((i) => (
            <group key={i} position={[0, 0, -2.05]} rotation-z={(i * Math.PI) / 2 + Math.PI / 4}>
              <mesh material={mats.fin} position={[0, 0.85, -0.25]} rotation-x={-0.18}>
                <boxGeometry args={[0.05, 0.7, 0.9]} />
              </mesh>
            </group>
          ))}
          {/* propeller behind the tail */}
          <mesh material={mats.brass} position={[0, 0, -2.78]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.05, 0.09, 0.22, 8]} />
          </mesh>
          <group ref={prop} position={[0, 0, -2.9]}>
            {[0, 1, 2].map((i) => (
              <mesh key={i} material={mats.wood} rotation-z={(i * Math.PI * 2) / 3} position={[0, 0, 0]}>
                <boxGeometry args={[0.09, 0.95, 0.02]} />
              </mesh>
            ))}
          </group>
          {/* a pennant streaming from the top */}
          <mesh material={mats.brass} position={[0, 1.2, -0.6]}>
            <cylinderGeometry args={[0.015, 0.015, 0.5, 4]} />
          </mesh>
          <group ref={flag} position={[0, 1.35, -0.62]}>
            <mesh material={mats.flag} position={[0, 0, -0.22]} rotation-y={Math.PI / 2}>
              <planeGeometry args={[0.44, 0.18]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
