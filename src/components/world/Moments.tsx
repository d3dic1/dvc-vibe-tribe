"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { CELL, roomPoint, rng, towerHeight } from "./layout";
import { fx, atmo, type FxEvent } from "./fx";
import { glowTexture } from "./Atmosphere";
import { sound } from "./audio";

/**
 * One-off moments in the world: the hot-air balloon, vote petals, launch fireworks,
 * paper-plane notes and the mailboxes they land in.
 */

/* ---------- hot-air balloon ---------- */

let stripeTex: THREE.Texture | null = null;
function balloonTexture() {
  if (stripeTex) return stripeTex;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  const cols = ["#F7A6B8", "#FFF3E2", "#B8A6F0", "#FFF3E2", "#FFC86B", "#FFF3E2", "#8FD3C7", "#FFF3E2"];
  cols.forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect((i * 256) / cols.length, 0, 256 / cols.length + 1, 64);
  });
  // a band round the middle
  g.fillStyle = "rgba(45,35,70,0.85)";
  g.fillRect(0, 40, 256, 3);
  stripeTex = new THREE.CanvasTexture(c);
  stripeTex.colorSpace = THREE.SRGBColorSpace;
  return stripeTex;
}

const envelopeGeo = (() => {
  // a teardrop: wide crown, tapering to the throat over the basket
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const a = t * Math.PI;
    const r = Math.sin(a) * (0.62 + 0.38 * Math.sin(a * 0.5 + 0.6)) * 0.95;
    pts.push(new THREE.Vector2(Math.max(0.16 * (1 - t), r), 1.15 - Math.cos(a) * 1.05 - (t > 0.5 ? 0 : 0)));
  }
  pts.reverse();
  return new THREE.LatheGeometry(pts, 32);
})();

export function Balloon({ scale }: { scale: React.RefObject<number> }) {
  const group = useRef<THREE.Group>(null);
  const flame = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: balloonTexture(), emissiveMap: balloonTexture(), emissive: "#FFB36B", emissiveIntensity: 0, roughness: 0.75, side: THREE.DoubleSide }), []);
  const wicker = useMemo(() => new THREE.MeshStandardMaterial({ color: "#B98A5E", roughness: 1 }), []);
  const rim = useMemo(() => new THREE.MeshStandardMaterial({ color: "#7A5238", roughness: 1 }), []);
  const rope = useMemo(() => new THREE.MeshBasicMaterial({ color: "#5E4C7A" }), []);
  useFrame(({ clock }) => {
    const s = scale.current ?? 0;
    if (group.current) {
      group.current.visible = s > 0.01;
      group.current.scale.setScalar(Math.max(0.001, s));
      group.current.rotation.z = Math.sin(clock.elapsedTime * 1.1) * 0.03;
    }
    // the burner lights the envelope from inside after dark
    mat.emissiveIntensity = atmo.night * (0.5 + Math.sin(clock.elapsedTime * 23) * 0.06);
    if (flame.current) flame.current.scale.setScalar(0.7 + Math.sin(clock.elapsedTime * 31) * 0.15 + Math.sin(clock.elapsedTime * 13) * 0.1);
  });
  const corners: [number, number][] = [
    [0.33, 0.33],
    [-0.33, 0.33],
    [0.33, -0.33],
    [-0.33, -0.33],
  ];
  return (
    <group ref={group} visible={false}>
      {/* basket around the rider's legs */}
      <mesh material={wicker} position={[0, 0.02, 0]} castShadow>
        <boxGeometry args={[0.76, 0.04, 0.76]} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} material={wicker} position={[Math.sin((i * Math.PI) / 2) * 0.36, 0.24, Math.cos((i * Math.PI) / 2) * 0.36]} rotation-y={(i * Math.PI) / 2} castShadow>
          <boxGeometry args={[0.76, 0.44, 0.05]} />
        </mesh>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={`r${i}`} material={rim} position={[Math.sin((i * Math.PI) / 2) * 0.37, 0.47, Math.cos((i * Math.PI) / 2) * 0.37]} rotation-y={(i * Math.PI) / 2}>
          <boxGeometry args={[0.8, 0.06, 0.08]} />
        </mesh>
      ))}
      {/* ropes up to the envelope */}
      {corners.map(([x, z], i) => {
        const from = new THREE.Vector3(x, 0.48, z);
        const to = new THREE.Vector3(x * 0.55, 1.75, z * 0.55);
        const mid = from.clone().add(to).multiplyScalar(0.5);
        const len = from.distanceTo(to);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
        return (
          <mesh key={i} material={rope} position={mid} quaternion={q}>
            <cylinderGeometry args={[0.012, 0.012, len, 4]} />
          </mesh>
        );
      })}
      {/* burner */}
      <mesh position={[0, 1.78, 0]} ref={flame}>
        <coneGeometry args={[0.09, 0.32, 8]} />
        <meshBasicMaterial color="#FFB547" transparent opacity={0.9} />
      </mesh>
      <mesh geometry={envelopeGeo} material={mat} position={[0, 1.85, 0]} scale={[1.25, 1.2, 1.25]} castShadow />
    </group>
  );
}

/* ---------- petals and fireworks share a simple particle pool ---------- */

type P = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; spin: number; c: THREE.Color; kind: "petal" | "spark" };

export function Moments({ rooms, listener, reduce }: { rooms: PublicRoom[]; listener: React.RefObject<THREE.Vector3>; reduce: boolean }) {
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const parts = useRef<P[]>([]);
  const PETALS = 260;
  const SPARKS = 900;
  const petalMesh = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.22, 0.15);
    const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true });
    const im = new THREE.InstancedMesh(g, m, PETALS);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.count = 0;
    im.frustumCulled = false;
    return im;
  }, []);
  const sparkGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const sparkMat = useMemo(() => new THREE.PointsMaterial({ size: 0.8, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  const rockets = useRef<{ x: number; y: number; z: number; top: number; c: THREE.Color[]; t: number }[]>([]);

  const top = (r: PublicRoom) => new THREE.Vector3(r.gx * CELL, towerHeight(r.net), r.gy * CELL);
  const dist = (v: THREE.Vector3) => (listener.current ? listener.current.distanceTo(v) : 30);

  useEffect(
    () =>
      fx.on((e: FxEvent) => {
        if (reduce && e.type !== "emote") return;
        if (e.type === "petals" || e.type === "coins") {
          const r = byId.get(e.roomId);
          if (!r) return;
          const c = top(r);
          const rr = rng(Math.random() * 1e6);
          const cols = (e.type === "coins" ? ["#FFD54A", "#F5B92E", "#FFE89A", "#E0A21B"] : ["#F7A6B8", "#FFD1DC", "#FFFFFF", "#FFC2D1", r.spec?.accent ?? "#FFB547"]).map((x) => new THREE.Color(x));
          for (let i = 0; i < 110; i++) {
            const a = rr() * Math.PI * 2;
            const sp = 0.6 + rr() * 1.8;
            parts.current.push({ x: c.x + (rr() - 0.5) * 2.5, y: c.y + 0.6 + rr() * 1.4, z: c.z + (rr() - 0.5) * 2.5, vx: Math.cos(a) * sp, vy: 2.2 + rr() * 2.6, vz: Math.sin(a) * sp, life: 0, max: 3.5 + rr() * 2.5, spin: rr() * 10, c: cols[Math.floor(rr() * cols.length)], kind: "petal" });
          }
          sound.play("grow", Math.max(0.05, 0.5 - dist(c) / 80));
        }
        if (e.type === "firework") {
          const r = byId.get(e.roomId);
          if (!r) return;
          const c = top(r);
          const accent = new THREE.Color(r.spec?.accent ?? "#FFB547");
          rockets.current.push({ x: c.x + (Math.random() - 0.5) * 1.5, y: c.y + 0.5, z: c.z + (Math.random() - 0.5) * 1.5, top: c.y + 8 + Math.random() * 3, c: [accent, new THREE.Color("#FFF3D6"), new THREE.Color(["#F7A6B8", "#B8A6F0", "#8FD3C7"][Math.floor(Math.random() * 3)])], t: 0 });
          sound.firework(Math.max(0, 1 - dist(c) / 70));
        }
      }),
    [byId, reduce],
  );

  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    // rockets climb, then burst into sparks
    rockets.current = rockets.current.filter((k) => {
      k.t += dt;
      k.y += dt * 11;
      parts.current.push({ x: k.x, y: k.y, z: k.z, vx: (Math.random() - 0.5) * 0.3, vy: -0.5, vz: (Math.random() - 0.5) * 0.3, life: 0, max: 0.5, spin: 0, c: new THREE.Color("#FFE2A8"), kind: "spark" });
      if (k.y < k.top) return true;
      for (let i = 0; i < 180; i++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(1 - u * u);
        const sp = 6.5 + Math.random() * 2;
        parts.current.push({ x: k.x, y: k.y, z: k.z, vx: Math.cos(a) * rr * sp, vy: u * sp, vz: Math.sin(a) * rr * sp, life: 0, max: 1.6 + Math.random() * 0.9, spin: 0, c: k.c[i % k.c.length], kind: "spark" });
      }
      return false;
    });

    let pi = 0;
    let si = 0;
    const pos = sparkGeo.attributes.position.array as Float32Array;
    const col = sparkGeo.attributes.color.array as Float32Array;
    parts.current = parts.current.filter((p) => {
      p.life += dt;
      if (p.life > p.max) return false;
      if (p.kind === "petal") {
        p.vy -= 2.4 * dt;
        if (p.vy < -0.7) p.vy = -0.7;
        p.vx *= 1 - dt * 0.6;
        p.vz *= 1 - dt * 0.6;
        p.x += (p.vx + Math.sin(p.life * 3 + p.spin) * 0.5) * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + Math.cos(p.life * 2.6 + p.spin) * 0.5) * dt;
        if (pi < PETALS) {
          o.position.set(p.x, p.y, p.z);
          o.rotation.set(p.life * 4 + p.spin, p.life * 3, p.spin);
          const f = Math.min(1, (p.max - p.life) * 2);
          o.scale.setScalar(f);
          o.updateMatrix();
          petalMesh.setMatrixAt(pi, o.matrix);
          petalMesh.setColorAt(pi, p.c);
          pi++;
        }
      } else {
        p.vy -= 3.2 * dt;
        p.vx *= 1 - dt * 1.2;
        p.vy *= 1 - dt * 1.2;
        p.vz *= 1 - dt * 1.2;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (si < SPARKS) {
          const f = Math.pow(1 - p.life / p.max, 1.5) * (0.75 + Math.random() * 0.25);
          pos.set([p.x, p.y, p.z], si * 3);
          col.set([p.c.r * f, p.c.g * f, p.c.b * f], si * 3);
          si++;
        }
      }
      return true;
    });
    petalMesh.count = pi;
    petalMesh.instanceMatrix.needsUpdate = true;
    if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
    sparkGeo.setDrawRange(0, si);
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  });

  return (
    <>
      <primitive object={petalMesh} />
      <points geometry={sparkGeo} material={sparkMat} frustumCulled={false} />
      <Planes rooms={rooms} listener={listener} />
    </>
  );
}

/* ---------- paper planes ---------- */

const planeGeo = (() => {
  // a folded dart: two wings and a keel
  const g = new THREE.BufferGeometry();
  const v = [
    // left wing
    0, 0, 0.45, -0.24, 0.02, -0.25, 0, 0, -0.18,
    // right wing
    0, 0, 0.45, 0, 0, -0.18, 0.24, 0.02, -0.25,
    // keel
    0, 0, 0.45, 0, 0, -0.18, 0, -0.1, -0.2,
  ];
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
})();

export function mailboxPoint(r: PublicRoom): THREE.Vector3 {
  const [x, z] = roomPoint(r.gx, r.gy, 0.35, 3.72);
  return new THREE.Vector3(x, towerHeight(r.net), z);
}

function Planes({ rooms, listener }: { rooms: PublicRoom[]; listener: React.RefObject<THREE.Vector3> }) {
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const [flights, setFlights] = useState<{ id: number; from: THREE.Vector3; to: THREE.Vector3; roomId: string; dur: number }[]>([]);
  const n = useRef(0);
  useEffect(
    () =>
      fx.on((e) => {
        if (e.type !== "plane") return;
        const r = byId.get(e.roomId);
        if (!r) return;
        const to = mailboxPoint(r).add(new THREE.Vector3(0, 0.9, 0));
        const from = e.from ? new THREE.Vector3(e.from[0], 1.1, e.from[1]) : to.clone().add(new THREE.Vector3(-18, 6, 14));
        if (e.from) from.y += Math.max(0, to.y - 1);
        const dur = THREE.MathUtils.clamp(from.distanceTo(to) / 6, 2, 5.5);
        setFlights((f) => [...f, { id: ++n.current, from, to, roomId: r.id, dur }]);
        if (e.mine || (listener.current && listener.current.distanceTo(from) < 20)) sound.play("toss", 0.6);
      }),
    [byId, listener],
  );
  return (
    <>
      {flights.map((f) => (
        <Plane
          key={f.id}
          f={f}
          onDone={() => {
            setFlights((all) => all.filter((x) => x.id !== f.id));
            fx.emit({ type: "landed", roomId: f.roomId });
            const d = listener.current ? listener.current.distanceTo(f.to) : 30;
            sound.play("land", Math.max(0.05, 0.8 - d / 40));
          }}
        />
      ))}
    </>
  );
}

function Plane({ f, onDone }: { f: { from: THREE.Vector3; to: THREE.Vector3; dur: number }; onDone: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  const prev = useMemo(() => f.from.clone(), [f]);
  const done = useRef(false);
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05) / f.dur;
    const u = Math.min(1, t.current);
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const g = ref.current;
    if (!g) return;
    const p = new THREE.Vector3().lerpVectors(f.from, f.to, e);
    p.y += Math.sin(u * Math.PI) * (2.5 + f.from.distanceTo(f.to) * 0.08) + Math.sin(u * 18) * 0.06;
    g.position.copy(p);
    if (p.distanceToSquared(prev) > 1e-6) {
      g.lookAt(p.clone().add(p.clone().sub(prev)));
      g.rotateZ(Math.sin(u * 9) * 0.35);
    }
    prev.copy(p);
    if (u >= 1 && !done.current) {
      done.current = true;
      onDone();
    }
  });
  return (
    <group ref={ref} position={f.from} scale={1.8}>
      <mesh geometry={planeGeo} castShadow>
        <meshStandardMaterial color="#FFFBF2" side={THREE.DoubleSide} roughness={0.9} />
      </mesh>
    </group>
  );
}

/* ---------- mailbox on every island ---------- */

export function Mailbox({ room, accent }: { room: PublicRoom; accent: string }) {
  const flag = useRef<THREE.Group>(null);
  const box = useRef<THREE.Group>(null);
  const up = useRef(0);
  const bounce = useRef(0);
  useEffect(
    () =>
      fx.on((e) => {
        if (e.type === "landed" && e.roomId === room.id) {
          up.current = 9;
          bounce.current = 1;
        }
      }),
    [room.id],
  );
  useFrame((_, dt) => {
    up.current = Math.max(0, up.current - dt);
    bounce.current = Math.max(0, bounce.current - dt * 2.5);
    if (flag.current) {
      const want = up.current > 0 ? 0 : -Math.PI / 2;
      flag.current.rotation.z += (want - flag.current.rotation.z) * Math.min(1, dt * 6);
    }
    if (box.current) box.current.scale.setScalar(1 + Math.sin(bounce.current * 14) * bounce.current * 0.12);
  });
  const [x, z] = roomPoint(0, 0, 0.35, 3.72);
  return (
    <group position={[x, 0, z]} rotation-y={Math.PI / 4}>
      <mesh position-y={0.32} castShadow>
        <boxGeometry args={[0.06, 0.64, 0.06]} />
        <meshStandardMaterial color="#7A5238" />
      </mesh>
      <group ref={box} position-y={0.7}>
        <mesh castShadow>
          <boxGeometry args={[0.2, 0.18, 0.3]} />
          <meshStandardMaterial color={accent} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.09, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.1, 0.1, 0.2, 12, 1, false, 0, Math.PI]} />
          <meshStandardMaterial color={accent} roughness={0.6} />
        </mesh>
        <group ref={flag} position={[0.11, 0.02, -0.08]} rotation-z={-Math.PI / 2}>
          <mesh position={[0, 0.12, 0]}>
            <boxGeometry args={[0.015, 0.24, 0.015]} />
            <meshStandardMaterial color="#E2556B" />
          </mesh>
          <mesh position={[0, 0.2, 0.045]}>
            <boxGeometry args={[0.015, 0.08, 0.09]} />
            <meshStandardMaterial color="#E2556B" />
          </mesh>
        </group>
      </group>
    </group>
  );
}
