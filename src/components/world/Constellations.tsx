"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { CELL } from "./layout";
import { atmo } from "./fx";

/**
 * After dark, a star hangs over every island, and lines of light join the islands people walk
 * between. The more a route is walked, the brighter its line: a map of the community in the sky.
 */

const HEIGHT = 13;

function starTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.15, "rgba(230,240,255,0.9)");
  grd.addColorStop(0.4, "rgba(160,190,255,0.25)");
  grd.addColorStop(1, "rgba(160,190,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  // four soft spikes
  g.globalCompositeOperation = "lighter";
  g.fillStyle = "rgba(220,232,255,0.5)";
  g.fillRect(31, 4, 2, 56);
  g.fillRect(4, 31, 56, 2);
  return new THREE.CanvasTexture(c);
}

export function Constellations({ rooms, trails }: { rooms: PublicRoom[]; trails: { a: string; b: string; count: number }[] }) {
  const group = useRef<THREE.Group>(null);
  const stars = useRef<(THREE.Sprite | null)[]>([]);
  const k = useRef(0);
  const pos = useMemo(() => new Map(rooms.map((r) => [r.id, new THREE.Vector3(r.gx * CELL, HEIGHT, r.gy * CELL)])), [rooms]);
  const starMat = useMemo(
    () => new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    [],
  );
  const beamMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#B9CCFF", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    [],
  );
  const faintMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#8FA6E8", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    [],
  );
  // one beam per pair of islands, however many ways round people walked it; brighter means walked more
  const beams = useMemo(() => {
    const pair = new Map<string, number>();
    for (const t of trails) {
      if (!pos.has(t.a) || !pos.has(t.b) || t.a === t.b) continue;
      const key = t.a < t.b ? `${t.a}|${t.b}` : `${t.b}|${t.a}`;
      pair.set(key, (pair.get(key) ?? 0) + t.count);
    }
    // neighbouring islands are always joined faintly, so the constellation has its shape from the start
    for (const r of rooms)
      for (const o of rooms) {
        if (r.id >= o.id || Math.abs(r.gx - o.gx) + Math.abs(r.gy - o.gy) !== 1) continue;
        const key = `${r.id}|${o.id}`;
        if (!pair.has(key)) pair.set(key, 0);
      }
    const max = Math.max(1, ...pair.values());
    const up = new THREE.Vector3(0, 1, 0);
    return [...pair].map(([key, n]) => {
      const [a, b] = key.split("|").map((id) => pos.get(id)!);
      const lit = n ? 0.3 + 0.7 * (Math.log(1 + n) / Math.log(1 + max)) : 0;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const dir = b.clone().sub(a);
      return { key, mid, len: dir.length(), q: new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()), r: n ? 0.08 + 0.1 * lit : 0.05, walked: n > 0 };
    });
  }, [trails, pos, rooms]);

  useFrame(({ clock }, dt) => {
    const want = THREE.MathUtils.smoothstep(atmo.night, 0.45, 0.85) * (1 - atmo.rain * 0.8);
    k.current += (want - k.current) * Math.min(1, dt * 1.5);
    const g = group.current;
    if (!g) return;
    g.visible = k.current > 0.01;
    if (!g.visible) return;
    beamMat.opacity = k.current * 0.8;
    faintMat.opacity = k.current * 0.4;
    starMat.opacity = k.current;
    const t = clock.elapsedTime;
    stars.current.forEach((s, i) => s && s.scale.setScalar(1.5 + Math.sin(t * 2.3 + i * 1.7) * 0.25));
  });

  return (
    <group ref={group} visible={false}>
      {beams.map((bm) => (
        <mesh key={bm.key} material={bm.walked ? beamMat : faintMat} position={bm.mid} quaternion={bm.q} scale={[bm.r, bm.len, bm.r]} renderOrder={6}>
          <cylinderGeometry args={[1, 1, 1, 6, 1, true]} />
        </mesh>
      ))}
      {rooms.map((r, i) => (
        <sprite key={r.id} ref={(el) => void (stars.current[i] = el)} material={starMat} position={pos.get(r.id)!} renderOrder={6} />
      ))}
    </group>
  );
}
