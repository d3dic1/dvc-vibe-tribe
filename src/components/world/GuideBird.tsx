"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { atmo } from "./fx";

/**
 * Wick, the field guide's lantern bird: it keeps close to the visitor's shoulder, hovering and
 * fluttering, and drifts a little ahead when they walk. It glows brighter after dark.
 */

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,240,200,1)");
  grd.addColorStop(0.3, "rgba(255,200,110,0.6)");
  grd.addColorStop(1, "rgba(255,170,80,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function GuideBird({ follow, reduce }: { follow: THREE.Vector3; reduce: boolean }) {
  const g = useRef<THREE.Group>(null);
  const wl = useRef<THREE.Group>(null);
  const wr = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Sprite>(null);
  const mats = useMemo(
    () => ({
      body: new THREE.MeshBasicMaterial({ color: "#FFE2A8", toneMapped: false }),
      wing: new THREE.MeshBasicMaterial({ color: "#FFC86B", side: THREE.DoubleSide, toneMapped: false }),
      eye: new THREE.MeshBasicMaterial({ color: "#3B2E5C" }),
      beak: new THREE.MeshBasicMaterial({ color: "#E08E2B" }),
      glow: new THREE.SpriteMaterial({ map: glowTexture(), color: "#FFC46B", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    }),
    [],
  );
  const last = useMemo(() => follow.clone(), [follow]);
  const want = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, rawDt) => {
    const b = g.current;
    if (!b) return;
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    // which way is the visitor going?
    const vx = (follow.x - last.x) / Math.max(dt, 1e-3);
    const vz = (follow.z - last.z) / Math.max(dt, 1e-3);
    last.copy(follow);
    const moving = Math.hypot(vx, vz) > 0.3;
    // over the right shoulder, ahead a little when walking
    want.set(follow.x + 0.55 + (moving ? vx * 0.12 : Math.sin(t * 0.7) * 0.25), follow.y + 1.45 + Math.sin(t * 2.1) * 0.08, follow.z + 0.35 + (moving ? vz * 0.12 : Math.cos(t * 0.6) * 0.2));
    if (b.position.lengthSq() === 0) b.position.copy(want);
    b.position.lerp(want, Math.min(1, dt * (reduce ? 8 : 3.5)));
    const face = moving ? Math.atan2(vx, vz) : Math.PI / 4 + Math.sin(t * 0.5) * 0.4;
    let d = face - b.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    b.rotation.y += d * Math.min(1, dt * 5);
    const flap = Math.sin(t * (moving ? 18 : 11)) * (reduce ? 0.2 : 0.75);
    if (wl.current) wl.current.rotation.z = flap;
    if (wr.current) wr.current.rotation.z = -flap;
    if (halo.current) halo.current.scale.setScalar(0.9 + atmo.night * 0.8);
    mats.glow.opacity = 0.45 + atmo.night * 0.5;
  });
  return (
    <group ref={g}>
      <sprite ref={halo} material={mats.glow} />
      <mesh material={mats.body} scale={[0.09, 0.08, 0.13]}>
        <sphereGeometry args={[1, 12, 8]} />
      </mesh>
      <mesh material={mats.body} position={[0, 0.06, 0.1]} scale={0.065}>
        <sphereGeometry args={[1, 10, 8]} />
      </mesh>
      <mesh material={mats.eye} position={[0.035, 0.08, 0.145]} scale={0.012}>
        <sphereGeometry args={[1, 6, 4]} />
      </mesh>
      <mesh material={mats.eye} position={[-0.035, 0.08, 0.145]} scale={0.012}>
        <sphereGeometry args={[1, 6, 4]} />
      </mesh>
      <mesh material={mats.beak} position={[0, 0.05, 0.17]} rotation-x={Math.PI / 2}>
        <coneGeometry args={[0.018, 0.05, 6]} />
      </mesh>
      {/* a tail like a candle flame */}
      <mesh material={mats.wing} position={[0, 0.02, -0.17]} rotation-x={-1.2}>
        <coneGeometry args={[0.04, 0.16, 6]} />
      </mesh>
      <group ref={wl} position={[0.05, 0.03, 0]}>
        <mesh material={mats.wing} position={[0.13, 0, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.26, 0.12]} />
        </mesh>
      </group>
      <group ref={wr} position={[-0.05, 0.03, 0]}>
        <mesh material={mats.wing} position={[-0.13, 0, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.26, 0.12]} />
        </mesh>
      </group>
    </group>
  );
}
