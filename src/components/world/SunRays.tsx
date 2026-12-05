"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { atmo } from "./fx";
import { rng } from "./layout";
import { SUN_DIR } from "./Sky";

/**
 * Shafts of low sun slanting through the air between the islands at dawn and golden hour. Each one
 * is a long soft quad lying along the light's path and turned to face the camera around that path
 * (so it never shows its edge), with an additive warm glow that breathes slowly.
 */

const COUNT = 8;

function shaftTexture() {
  const W = 64,
    H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    // bright where it enters the air, fading out before it reaches the clouds below
    const along = Math.pow(Math.sin(Math.PI * Math.min(1, v * 1.25)), 1.4) * (1 - v * 0.55);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const across = Math.pow(Math.sin(Math.PI * u), 2.2);
      const a = Math.round(255 * along * across);
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a;
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

const bump = (h: number, at: number, width: number) => Math.max(0, 1 - Math.abs(h - at) / width);

export function SunRays({ center, radius }: { center: [number, number]; radius: number }) {
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const strength = useRef(0);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: shaftTexture(),
        color: "#FFC98A",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      }),
    [],
  );
  const shafts = useMemo(() => {
    const r = rng(31);
    return Array.from({ length: COUNT }, () => {
      const a = r() * Math.PI * 2;
      const d = radius * (0.25 + r() * 0.9);
      return { x: center[0] + Math.cos(a) * d, z: center[1] + Math.sin(a) * d, y: 2 + r() * 8, w: 2.2 + r() * 4.5, len: 38 + r() * 26, phase: r() * 10, speed: 0.15 + r() * 0.2 };
    });
  }, [center, radius]);
  // light travels away from the sun
  const axis = useMemo(() => SUN_DIR.clone().negate().normalize(), []);
  const tmp = useMemo(() => ({ toCam: new THREE.Vector3(), x: new THREE.Vector3(), n: new THREE.Vector3(), m: new THREE.Matrix4() }), []);

  useFrame(({ camera, clock }, dt) => {
    const h = atmo.hour;
    const want = Math.max(bump(h, 6.6, 1.7), bump(h, 18, 1.9)) * (1 - atmo.rain) * (1 - atmo.night * 0.8);
    strength.current += (want - strength.current) * Math.min(1, dt * 0.8);
    const k = strength.current;
    mat.opacity = k * 0.22;
    const t = clock.elapsedTime;
    shafts.forEach((s, i) => {
      const m = meshes.current[i];
      if (!m) return;
      m.visible = k > 0.01;
      if (!m.visible) return;
      // centre of the shaft, then face the camera around the shaft's own axis
      m.position.set(s.x, s.y, s.z);
      tmp.toCam.subVectors(camera.position, m.position);
      tmp.x.crossVectors(axis, tmp.toCam).normalize();
      tmp.n.crossVectors(axis, tmp.x).normalize(); // x, -axis, n: a right-handed basis
      // plane's local +y runs back up towards the sun (the bright end of the texture)
      tmp.m.makeBasis(tmp.x, axis.clone().negate(), tmp.n);
      m.quaternion.setFromRotationMatrix(tmp.m);
      const breathe = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
      m.scale.set(s.w * (0.85 + breathe * 0.3), s.len, 1);
    });
  });

  return (
    <group>
      {shafts.map((s, i) => (
        <mesh key={i} ref={(el) => void (meshes.current[i] = el)} material={mat} visible={false} renderOrder={5}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
    </group>
  );
}
