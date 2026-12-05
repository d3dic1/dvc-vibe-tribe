"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { roomPoint, towerHeight } from "./layout";
import { atmo } from "./fx";
import { sound } from "./audio";

/**
 * Agents at work. While an owner's AI agent is calling Vibe Tribe (MCP or the API), a little
 * builder bot hovers over their island: it hops between spots, taps the floor with its hammer and
 * throws sparks, with a tag saying what it is doing. It packs up a minute after the last call.
 */

export type AgentWork = { who: string | null; doing: string; at: number; key: number };

const LINGER = 75_000;
/** a bit bigger than a person, so it reads from the overview */
const SIZE = 1.7;

function sparkTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, "rgba(255,250,220,1)");
  grd.addColorStop(0.35, "rgba(255,200,90,0.8)");
  grd.addColorStop(1, "rgba(255,150,60,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

const shell = new THREE.MeshStandardMaterial({ color: "#F4F1FF", roughness: 0.45 });
const trim = new THREE.MeshStandardMaterial({ color: "#7C6BC4", roughness: 0.6 });
const face = new THREE.MeshBasicMaterial({ color: "#2A2342" });
const eyes = new THREE.MeshBasicMaterial({ color: "#7DF9E1", toneMapped: false });
const metal = new THREE.MeshStandardMaterial({ color: "#C9C4D6", roughness: 0.35, metalness: 0.6 });
const wood = new THREE.MeshStandardMaterial({ color: "#B07A4C", roughness: 0.9 });
const tip = new THREE.MeshBasicMaterial({ color: "#FF8FA3", toneMapped: false });

/** spots on the island floor the bot works at, avoiding the mainframe corner */
const SPOTS: [number, number][] = [
  [1.2, 1.4],
  [2.6, 2.2],
  [1.6, 3.0],
  [3.0, 3.1],
  [2.1, 1.0],
];

const N_SPARK = 10;

function Bot({ room, work, reduce, label }: { room: PublicRoom; work: AgentWork; reduce: boolean; label: boolean }) {
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const prop = useRef<THREE.Group>(null);
  const light = useRef<THREE.MeshBasicMaterial>(null);
  const sparks = useRef<(THREE.Sprite | null)[]>([]);
  const sparkMat = useMemo(() => new THREE.SpriteMaterial({ map: sparkTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), []);
  const top = towerHeight(room.net);
  const st = useRef({
    // islands left of or above the plaza have negative grid coordinates
    spot: (((room.gx * 3 + room.gy) % SPOTS.length) + SPOTS.length) % SPOTS.length,
    hold: 0,
    tap: 0,
    lastKey: -1,
    burst: 0,
    show: 0,
    pos: new THREE.Vector3(),
    flyFrom: new THREE.Vector3(),
    sp: Array.from({ length: N_SPARK }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 })),
  });
  const want = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }, rawDt) => {
    const b = g.current;
    if (!b) return;
    const dt = Math.min(rawDt, 0.05);
    const s = st.current;
    const t = clock.elapsedTime;
    const alive = Date.now() - work.at < LINGER;
    s.show += ((alive ? 1 : 0) - s.show) * Math.min(1, dt * 3);
    b.visible = s.show > 0.02;
    if (!b.visible) return;
    b.scale.setScalar(s.show * SIZE);
    // a new call: hop to a new spot and make a bigger shower of sparks
    if (work.key !== s.lastKey) {
      if (s.lastKey !== -1) s.spot = (s.spot + 2) % SPOTS.length;
      s.lastKey = work.key;
      s.burst = 1;
      s.hold = 0;
    }
    s.hold += dt;
    if (s.hold > 6.5) {
      s.hold = 0;
      s.spot = (s.spot + 1) % SPOTS.length;
    }
    const [u, v] = SPOTS[s.spot];
    const [x, z] = roomPoint(room.gx, room.gy, u, v);
    want.set(x, top + 1.05, z);
    if (s.pos.lengthSq() === 0) s.pos.copy(want).add(new THREE.Vector3(0, 3, 0));
    const before = s.pos.clone();
    s.pos.lerp(want, Math.min(1, dt * (reduce ? 6 : 2.2)));
    const moving = before.distanceTo(s.pos) / Math.max(dt, 1e-3) > 0.4;
    b.position.copy(s.pos);
    b.position.y += reduce ? 0 : Math.sin(t * 2.4 + room.gx) * 0.05;
    // face where it's going, or the camera-ish front while it works
    const face = moving ? Math.atan2(want.x - before.x, want.z - before.z) : Math.PI / 4 + Math.sin(t * 0.6) * 0.3;
    let d = face - b.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    b.rotation.y += d * Math.min(1, dt * 4);
    if (body.current) body.current.rotation.x = moving ? 0.25 : 0;
    if (prop.current) prop.current.rotation.y += dt * 30;
    // hammer: a quick tap every ~0.6 s while it is settled, with sparks on the hit
    if (arm.current) {
      if (!moving && !reduce) {
        s.tap += dt * 1.7;
        const ph = s.tap % 1;
        arm.current.rotation.x = ph < 0.7 ? -1.1 * (ph / 0.7) : -1.1 + 1.9 * ((ph - 0.7) / 0.3);
        const hit = Math.floor(s.tap) !== Math.floor(s.tap - dt * 1.7);
        if (hit || s.burst > 0) {
          const n = s.burst > 0 ? N_SPARK : 4;
          s.burst = 0;
          let k = 0;
          for (const sp of s.sp) {
            if (sp.life > 0 && n < N_SPARK) continue;
            sp.p.set(s.pos.x + Math.sin(b.rotation.y) * 0.55, top + 0.08, s.pos.z + Math.cos(b.rotation.y) * 0.55);
            sp.v.set((Math.random() - 0.5) * 1.6, 1.2 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6);
            sp.life = 0.45 + Math.random() * 0.3;
            if (++k >= n) break;
          }
          if (label && hit && Math.random() < 0.35) sound.play("pluck", 0.12);
        }
      } else arm.current.rotation.x += (-0.3 - arm.current.rotation.x) * Math.min(1, dt * 6);
    }
    s.sp.forEach((sp, i) => {
      const el = sparks.current[i];
      if (!el) return;
      if (sp.life <= 0) {
        el.visible = false;
        return;
      }
      sp.life -= dt;
      sp.v.y -= 6 * dt;
      sp.p.addScaledVector(sp.v, dt);
      el.visible = true;
      // sparks live in world space; the bot group moves, so undo its transform
      el.position.copy(sp.p).sub(b.position);
      el.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), -b.rotation.y).divideScalar(Math.max(0.001, s.show * SIZE));
      el.scale.setScalar(0.18 * Math.min(1, sp.life * 3));
    });
    if (light.current) light.current.color.setHSL((t * 0.15) % 1 > 0.5 ? 0.95 : 0.47, 0.9, 0.65 + atmo.night * 0.1);
  });

  const who = work.who ?? "Their agent";
  return (
    <group ref={g} visible={false}>
      <group ref={body}>
        {/* rounded body and a face screen */}
        <mesh material={shell} castShadow>
          <boxGeometry args={[0.42, 0.36, 0.36]} />
        </mesh>
        <mesh material={shell} position={[0, 0.2, 0]} scale={[0.21, 0.1, 0.18]}>
          <sphereGeometry args={[1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh material={face} position={[0, 0.03, 0.182]}>
          <boxGeometry args={[0.32, 0.2, 0.01]} />
        </mesh>
        {[-1, 1].map((sx) => (
          <mesh key={sx} material={eyes} position={[sx * 0.075, 0.04, 0.19]}>
            <boxGeometry args={[0.05, 0.07, 0.01]} />
          </mesh>
        ))}
        <mesh material={trim} position={[0, -0.19, 0]}>
          <boxGeometry args={[0.44, 0.05, 0.38]} />
        </mesh>
        {/* antenna with a blinking light */}
        <mesh material={metal} position={[0.1, 0.36, -0.04]}>
          <cylinderGeometry args={[0.012, 0.012, 0.18, 5]} />
        </mesh>
        <mesh position={[0.1, 0.46, -0.04]}>
          <sphereGeometry args={[0.035, 8, 6]} />
          <meshBasicMaterial ref={light} color="#7DF9E1" toneMapped={false} />
        </mesh>
        {/* a little rotor underneath keeps it aloft */}
        <group ref={prop} position={[0, -0.28, 0]}>
          {[0, 1].map((i) => (
            <mesh key={i} material={metal} rotation-y={(i * Math.PI) / 2}>
              <boxGeometry args={[0.5, 0.012, 0.05]} />
            </mesh>
          ))}
        </group>
        <mesh material={trim} position={[0, -0.24, 0]}>
          <cylinderGeometry args={[0.05, 0.07, 0.07, 8]} />
        </mesh>
        {/* left arm waves for balance; right arm holds the hammer */}
        <mesh material={trim} position={[-0.25, -0.02, 0.04]} rotation-z={0.5}>
          <boxGeometry args={[0.05, 0.2, 0.05]} />
        </mesh>
        <group ref={arm} position={[0.25, 0.04, 0.02]}>
          <mesh material={trim} position={[0, -0.1, 0]}>
            <boxGeometry args={[0.05, 0.2, 0.05]} />
          </mesh>
          <mesh material={wood} position={[0, -0.2, 0.12]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.018, 0.018, 0.28, 5]} />
          </mesh>
          <mesh material={metal} position={[0, -0.2, 0.27]}>
            <boxGeometry args={[0.1, 0.08, 0.07]} />
          </mesh>
          <mesh material={tip} position={[0, -0.2, 0.31]}>
            <boxGeometry args={[0.1, 0.08, 0.012]} />
          </mesh>
        </group>
      </group>
      {Array.from({ length: N_SPARK }, (_, i) => (
        <sprite key={i} ref={(el) => void (sparks.current[i] = el)} material={sparkMat} visible={false} />
      ))}
      {label && (
        <Html position={[0, 0.7, 0]} center zIndexRange={[30, 0]} style={{ pointerEvents: "none" }}>
          <div className="agent-tag" key={work.key}>
            <span className="agent-dot" aria-hidden />
            <span>
              <b>{who}</b> is {work.doing}
            </span>
          </div>
        </Html>
      )}
    </group>
  );
}

export function AgentBots({ rooms, work, reduce, labels = true }: { rooms: PublicRoom[]; work: Record<string, AgentWork>; reduce: boolean; labels?: boolean }) {
  return (
    <>
      {rooms.map((r) => (work[r.id] ? <Bot key={r.id} room={r} work={work[r.id]} reduce={reduce} label={labels} /> : null))}
    </>
  );
}
