"use client";
import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Prop } from "@/lib/spec";
import { atmo } from "./fx";
import { glowTexture } from "./Atmosphere";
import { HALF, MAINFRAME } from "./layout";

/**
 * After dusk each room lights up from inside: warm pools under its lamps, a cool spill in front
 * of its screens and servers, and its own brand colour washing out from the mainframe.
 * Painted light, not real lights: flat additive pools cost almost nothing, so every island can
 * have them without slowing phones down.
 */

type Pool = { x: number; z: number; r: number; tone: "warm" | "cool" | "accent"; halo?: number };

const WARM = "#FFB45E";
const COOL = "#8FD3FF";

const SCREENS = new Set(["monitor", "laptop", "tv", "bigscreen", "server", "gacha", "register"]);

function poolsFor(props: Prop[]): Pool[] {
  const out: Pool[] = [
    // the mainframe faces into the room (+v), so its glow spills forward
    { x: MAINFRAME.u - 2, z: MAINFRAME.v - 2 + 0.75, r: 2.1, tone: "accent" },
  ];
  for (const p of props) {
    const x = p.u - 2,
      z = p.v - 2;
    if (p.kind === "lamp") out.push({ x, z, r: 2.6, tone: "warm", halo: 1.12 });
    else if (SCREENS.has(p.kind)) out.push({ x, z, r: p.kind === "bigscreen" || p.kind === "tv" ? 1.9 : 1.3, tone: "cool" });
    else if (p.kind === "fridge" || p.kind === "coffee" || p.kind === "radio") out.push({ x, z, r: 1.1, tone: "warm" });
  }
  // keep every pool on the floor: the glow fades to nothing at its radius, so cap that at the edge
  return out.slice(0, 9).map((p) => ({ ...p, r: Math.max(0.8, Math.min(p.r, HALF + 0.1 - Math.abs(p.x), HALF + 0.1 - Math.abs(p.z))) }));
}

const pool = new THREE.PlaneGeometry(1, 1);
const shared = { warm: null as THREE.MeshBasicMaterial | null, cool: null as THREE.MeshBasicMaterial | null, halo: null as THREE.SpriteMaterial | null };

function glowMat(color: string) {
  return new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
}

export function NightLights({ props, accent, asleep }: { props: Prop[]; accent: string; asleep?: boolean }) {
  const pools = useMemo(() => poolsFor(props), [props]);
  const mats = useMemo(() => {
    shared.warm ??= glowMat(WARM);
    shared.cool ??= glowMat(COOL);
    shared.halo ??= new THREE.SpriteMaterial({ map: glowTexture(), color: "#FFD08A", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    return { warm: shared.warm, cool: shared.cool, accent: glowMat(accent), halo: shared.halo };
  }, [accent]);

  useFrame(({ clock }) => {
    // the lights come on through dusk and are full by night; a lamp flickers a hair, like a bulb
    const n = THREE.MathUtils.smoothstep(atmo.night, 0.2, 0.75);
    const t = clock.elapsedTime;
    mats.warm.opacity = n * 0.55;
    mats.cool.opacity = n * (0.32 + Math.sin(t * 1.7) * 0.03);
    mats.accent.opacity = n * (0.5 + Math.sin(t * 1.1) * 0.05);
    mats.halo.opacity = n * 0.8;
  });

  // the owner is asleep (outside their hours): the room stays dark
  if (asleep) return null;
  return (
    <group position-y={0.03}>
      {pools.map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]}>
          <mesh geometry={pool} material={mats[p.tone]} rotation-x={-Math.PI / 2} scale={p.r * 2} renderOrder={2} />
          {p.halo && <sprite material={mats.halo} position-y={p.halo} scale={0.9} />}
        </group>
      ))}
    </group>
  );
}
