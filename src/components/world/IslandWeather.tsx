"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { weatherKind, type IslandWeather as Wx } from "@/lib/weather";
import { CELL, towerHeight } from "./layout";
import { atmo } from "./fx";

/**
 * The real weather where the owner is, as a little sky of its own over their island: a sun or moon,
 * a cloud, drizzle, rain, snow, fog or a thunderstorm with flashes.
 */

const puff = new THREE.IcosahedronGeometry(1, 1);
const cloudMat = new THREE.MeshLambertMaterial({ color: "#FFFFFF", emissive: "#FFFFFF", emissiveIntensity: 0.25 });
const greyMat = new THREE.MeshLambertMaterial({ color: "#9C98B5", emissive: "#4A4566", emissiveIntensity: 0.2 });
const sunMat = new THREE.MeshBasicMaterial({ color: "#FFC24B", toneMapped: false });
const rayMat = new THREE.MeshBasicMaterial({ color: "#FFD98A", toneMapped: false });
const moonMat = new THREE.MeshBasicMaterial({ color: "#FFF3D6", toneMapped: false });
const dropMat = new THREE.MeshBasicMaterial({ color: "#7FB2FF", transparent: true, opacity: 0.75 });
const snowMat = new THREE.MeshBasicMaterial({ color: "#FFFFFF" });
const fogMat = new THREE.MeshBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.35, depthWrite: false });
const boltMat = new THREE.MeshBasicMaterial({ color: "#FFF4A8", toneMapped: false, transparent: true });

const CLOUD: [number, number, number, number][] = [
  [0, 0, 0, 0.42],
  [0.38, -0.05, 0.05, 0.32],
  [-0.38, -0.06, -0.02, 0.3],
  [0.12, 0.18, -0.1, 0.3],
];

function Cloud({ dark }: { dark?: boolean }) {
  return (
    <group>
      {CLOUD.map(([x, y, z, s], i) => (
        <mesh key={i} geometry={puff} material={dark ? greyMat : cloudMat} position={[x, y, z]} scale={[s, s * 0.8, s]} />
      ))}
    </group>
  );
}

const FALL = 2.6;
function Falling({ kind, count, seed }: { kind: "rain" | "drizzle" | "snow"; count: number; seed: number }) {
  const inst = useRef<THREE.InstancedMesh>(null);
  const drops = useMemo(() => {
    let s = seed;
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: count }, () => ({ x: (r() - 0.5) * 1.3, z: (r() - 0.5) * 0.9, y: r() * FALL, sp: 0.8 + r() * 0.4, ph: r() * 6 }));
  }, [count, seed]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const sc = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, dt) => {
    const im = inst.current;
    if (!im) return;
    const speed = kind === "snow" ? 0.55 : kind === "drizzle" ? 3 : 5;
    drops.forEach((d, i) => {
      d.y -= dt * speed * d.sp;
      if (d.y < 0) d.y += FALL;
      const sway = kind === "snow" ? Math.sin(clock.elapsedTime * 1.3 + d.ph) * 0.08 : 0;
      p.set(d.x + sway, -0.2 - (FALL - d.y), d.z);
      m.compose(p, q, sc);
      im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={inst} args={[undefined, undefined, count]} material={kind === "snow" ? snowMat : dropMat} frustumCulled={false}>
      {kind === "snow" ? <icosahedronGeometry args={[0.035, 0]} /> : <boxGeometry args={[0.012, kind === "drizzle" ? 0.08 : 0.16, 0.012]} />}
    </instancedMesh>
  );
}

function Sky({ w, seed }: { w: Wx; seed: number }) {
  const kind = weatherKind(w.code);
  const rays = useRef<THREE.Group>(null);
  const bolt = useRef<THREE.Mesh>(null);
  const fog = useRef<THREE.Group>(null);
  const flash = useRef({ next: 3 + (seed % 5), t: -1 });
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (rays.current) rays.current.rotation.z = t * 0.4;
    if (fog.current) fog.current.children.forEach((c, i) => (c.position.x = Math.sin(t * 0.25 + i * 2) * 0.5));
    if (bolt.current) {
      const f = flash.current;
      if (f.t < 0 && t > f.next) f.t = 0;
      if (f.t >= 0) {
        f.t += dt;
        (bolt.current.material as THREE.MeshBasicMaterial).opacity = f.t < 0.08 || (f.t > 0.16 && f.t < 0.22) ? 1 : 0;
        if (f.t > 0.3) {
          f.t = -1;
          f.next = t + 4 + Math.random() * 6;
        }
      } else (bolt.current.material as THREE.MeshBasicMaterial).opacity = 0;
    }
  });
  // the island's own sun or moon goes by the owner's clock, not the visitor's
  const showSun = (kind === "clear" || kind === "partly") && w.isDay;
  const showMoon = (kind === "clear" || kind === "partly") && !w.isDay;
  return (
    <group>
      {showSun && (
        <group position={[0.35, 0.2, 0]}>
          <mesh material={sunMat}>
            <sphereGeometry args={[0.26, 16, 12]} />
          </mesh>
          <group ref={rays}>
            {Array.from({ length: 8 }, (_, i) => (
              <mesh key={i} material={rayMat} rotation-z={(i * Math.PI) / 4} position={[Math.cos((i * Math.PI) / 4) * 0.42, Math.sin((i * Math.PI) / 4) * 0.42, 0]}>
                <boxGeometry args={[0.14, 0.05, 0.02]} />
              </mesh>
            ))}
          </group>
        </group>
      )}
      {showMoon && (
        <mesh material={moonMat} position={[0.35, 0.25, 0]}>
          <sphereGeometry args={[0.2, 16, 12]} />
        </mesh>
      )}
      {kind === "partly" && (
        <group position={[-0.15, -0.05, 0.2]} scale={0.8}>
          <Cloud />
        </group>
      )}
      {(kind === "cloudy" || kind === "drizzle" || kind === "rain" || kind === "snow") && <Cloud dark={kind === "rain"} />}
      {kind === "storm" && (
        <>
          <Cloud dark />
          <mesh ref={bolt} material={boltMat} position={[0.05, -0.55, 0.1]} rotation-z={0.3}>
            <boxGeometry args={[0.05, 0.6, 0.02]} />
          </mesh>
        </>
      )}
      {(kind === "rain" || kind === "storm") && <Falling kind="rain" count={36} seed={seed} />}
      {kind === "drizzle" && <Falling kind="drizzle" count={18} seed={seed} />}
      {kind === "snow" && <Falling kind="snow" count={30} seed={seed} />}
      {kind === "fog" && (
        <group ref={fog} position={[0, -2.9, 0]}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} material={fogMat} position={[0, i * 0.18, (i - 1) * 0.5]} rotation-x={-Math.PI / 2}>
              <circleGeometry args={[1.1 - i * 0.2, 20]} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

export function IslandWeathers({ rooms, weather }: { rooms: PublicRoom[]; weather: Record<string, Wx> }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    // the little skies stay in their own weather; the world's own rain hides them a little
    if (group.current) group.current.visible = atmo.rain < 0.9;
  });
  return (
    <group ref={group}>
      {rooms.map((r, i) =>
        weather[r.id] ? (
          <group key={r.id} position={[r.gx * CELL + 0.6, towerHeight(r.net) + 3.3, r.gy * CELL - 0.6]}>
            <Sky w={weather[r.id]} seed={i * 97 + 13} />
          </group>
        ) : null,
      )}
    </group>
  );
}
