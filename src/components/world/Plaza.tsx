"use client";
import { useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { atmo } from "./fx";
import { BRIDGE_W, CELL, HALF, PLAZA_CENTER, PLAZA_HALF, type Walkable } from "./layout";
import { IslandBody } from "./Island";
import { DECOR } from "./models";
import { Model } from "./Props";
import { signTexture } from "./textures";

const stone = new THREE.MeshStandardMaterial({ color: "#F4E6DA", roughness: 0.85 });
const stone2 = new THREE.MeshStandardMaterial({ color: "#E6CFD6", roughness: 0.85 });
const paving = new THREE.MeshStandardMaterial({ color: "#F7EADF", roughness: 0.9 });

/** Tribe Center: one big island across the four centre cells, with the arch everyone walks through. */
export function Plaza({ onGround }: { onGround: (p: THREE.Vector3) => void }) {
  const size = PLAZA_HALF * 2;
  const sign = useMemo(() => signTexture("Tribe Center", "board", "#FFB547"), []);
  const water = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (water.current) water.current.emissiveIntensity = 0.25 + Math.sin(clock.elapsedTime * 1.4) * 0.08;
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return;
    e.stopPropagation();
    onGround(e.point.clone());
  };
  // decor ring
  const trees: [number, number, number][] = [
    [-3.6, -3.6, 1.9],
    [3.4, -3.9, 2.3],
    [-3.9, 3.3, 2.1],
    [4.5, -1.9, 1.7],
    [-1.2, -4.3, 1.4],
  ];
  return (
    <group position={[PLAZA_CENTER[0], 0, PLAZA_CENTER[1]]}>
      <group onClick={click}>
        <IslandBody seed="plaza" width={size} depth={size} />
        <mesh rotation-x={-Math.PI / 2} position-y={0.012} receiveShadow material={paving}>
          <circleGeometry args={[3.2, 48]} />
        </mesh>
        {/* paths out to each side */}
        {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((a) => (
          <mesh key={a} rotation={[-Math.PI / 2, 0, a]} position={[Math.sin(a) * 4.2, 0.011, Math.cos(a) * 4.2]} material={paving} receiveShadow>
            <planeGeometry args={[1.4, 3]} />
          </mesh>
        ))}
      </group>

      {/* the arch, turned to face the morning camera */}
      <group rotation-y={Math.PI / 4}>
        {[-1.35, 1.35].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh material={stone2} position-y={0.15} castShadow receiveShadow>
              <boxGeometry args={[0.8, 0.3, 0.8]} />
            </mesh>
            <mesh material={stone} position-y={1.45} castShadow receiveShadow>
              <boxGeometry args={[0.55, 2.4, 0.55]} />
            </mesh>
          </group>
        ))}
        <mesh material={stone} position-y={2.65} rotation-z={0} castShadow>
          <torusGeometry args={[1.35, 0.28, 8, 24, Math.PI]} />
        </mesh>
        <mesh material={stone2} position-y={4.15} castShadow>
          <boxGeometry args={[1.0, 0.36, 0.5]} />
        </mesh>
        <mesh position={[0, 3.25, 0.3]}>
          <planeGeometry args={[1.9, 0.6]} />
          <meshBasicMaterial map={sign} toneMapped={false} transparent />
        </mesh>
        <mesh position={[0, 3.25, -0.3]} rotation-y={Math.PI}>
          <planeGeometry args={[1.9, 0.6]} />
          <meshBasicMaterial map={sign} toneMapped={false} transparent />
        </mesh>
      </group>

      {/* a wishing pool behind the arch */}
      <group position={[-2.1, 0, -2.1]}>
        <mesh material={stone2} position-y={0.18} castShadow receiveShadow>
          <cylinderGeometry args={[1.05, 1.1, 0.36, 24]} />
        </mesh>
        <mesh position-y={0.33} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.92, 24]} />
          <meshStandardMaterial ref={water} color="#9FD3F5" emissive="#BFE6FF" emissiveIntensity={0.25} roughness={0.2} />
        </mesh>
      </group>

      {trees.map(([x, z, s], i) => (
        <Model key={i} url={DECOR.trees[i % DECOR.trees.length]} size={s} position={[x, 0, z]} rotation-y={i * 1.3} sway={0.035} />
      ))}
      {[
        [2.2, -1.2, Math.PI / 4],
        [-1.2, 2.2, Math.PI / 4],
      ].map(([x, z, r], i) => (
        <Model key={i} url={DECOR.bench} size={1.25} position={[x, 0, z]} rotation-y={r + Math.PI} />
      ))}
      {[
        [3.2, 0.2],
        [0.2, 3.2],
        [-3.2, -0.2],
        [-0.2, -3.2],
      ].map(([x, z], i) => (
        <Model key={i} url={DECOR.lamp} size={1.5} position={[x, 0, z]} />
      ))}
      <Model url={DECOR.fruit} size={1} position={[-1.7, 0, 4.1]} rotation-y={Math.PI} />
      <Model url={DECOR.parasolB} size={1.7} position={[-2.75, 0, 4.3]} />
      <Model url={DECOR.campfire} size={0.8} position={[-3.3, 0, 1.6]} />
      <Model url={DECOR.log} size={1} position={[-3.9, 0, 0.8]} rotation-y={0.4} />
      {Array.from({ length: 10 }, (_, i) => (
        <Model key={`f${i}`} url={DECOR.flowers[i % DECOR.flowers.length]} size={0.38} position={[Math.cos(i * 0.63) * 4.75, 0, Math.sin(i * 0.63) * 4.75]} shadow={false} sway={0.12} />
      ))}
    </group>
  );
}

const plank = new THREE.MeshStandardMaterial({ color: "#D9A98A", roughness: 0.9 });
const plank2 = new THREE.MeshStandardMaterial({ color: "#C99579", roughness: 0.9 });
const rope = new THREE.MeshStandardMaterial({ color: "#8C6A8A", roughness: 1 });

/** Plank bridges between neighbouring islands; they slope when one side is a taller vote tower. */
export function Bridges({ walk }: { walk: Walkable }) {
  const bridges = useMemo(() => walk.bridges(), [walk]);
  return (
    <>
      {bridges.map(({ a, b }) => {
        const dx = b.gx - a.gx;
        const dz = b.gy - a.gy;
        const len = CELL - 2 * HALF + 0.5;
        const x = a.gx * CELL + dx * (CELL / 2);
        const z = a.gy * CELL + dz * (CELL / 2);
        const rise = b.top - a.top;
        const slope = Math.atan2(rise, CELL - 2 * HALF);
        const run = Math.hypot(len, rise);
        const y = (a.top + b.top) / 2;
        const n = Math.max(4, Math.round(run / 0.28));
        return (
          <group key={`${a.key}-${b.key}`} position={[x, y, z]} rotation-y={dx ? 0 : -Math.PI / 2}>
            <group rotation-z={slope}>
              {Array.from({ length: n }, (_, i) => (
                <mesh key={i} material={i % 2 ? plank : plank2} position={[-run / 2 + (i + 0.5) * (run / n), -0.06, 0]} castShadow receiveShadow>
                  <boxGeometry args={[run / n - 0.04, 0.1, BRIDGE_W]} />
                </mesh>
              ))}
              {[-1, 1].map((s) => (
                <group key={s}>
                  <mesh material={rope} position={[0, 0.5, (s * BRIDGE_W) / 2]} rotation-z={Math.PI / 2}>
                    <cylinderGeometry args={[0.025, 0.025, run]} />
                  </mesh>
                  {[-run / 2 + 0.1, 0, run / 2 - 0.1].map((px) => (
                    <mesh key={px} material={rope} position={[px, 0.25, (s * BRIDGE_W) / 2]}>
                      <cylinderGeometry args={[0.035, 0.035, 0.55]} />
                    </mesh>
                  ))}
                </group>
              ))}
            </group>
          </group>
        );
      })}
    </>
  );
}

/** Ghost islands where the next approved rooms can land. */
export function OpenPlots({ walk, onPick }: { walk: Walkable; onPick: () => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const plots = useMemo(() => walk.openPlots(), [walk]);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.12, depthWrite: false }), []);
  const edge = useMemo(() => new THREE.LineBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.55, depthWrite: false }), []);
  const geo = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(HALF * 2 - 0.4, 0.3, HALF * 2 - 0.4)), []);
  // softer after dark, so the outlines do not glare against the night sky
  useFrame(() => {
    mat.opacity = 0.12 - atmo.night * 0.11;
    edge.opacity = 0.55 - atmo.night * 0.38;
  });
  return (
    <>
      {plots.map(([gx, gy]) => (
        <group
          key={`${gx},${gy}`}
          position={[gx * CELL, -0.4, gy * CELL]}
          onClick={(e) => {
            if (e.delta > 8) return;
            e.stopPropagation();
            onPick();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHover(`${gx},${gy}`);
            document.body.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            setHover(null);
            document.body.style.cursor = "";
          }}
        >
          <mesh material={mat}>
            <boxGeometry args={[HALF * 2 - 0.4, 0.3, HALF * 2 - 0.4]} />
          </mesh>
          <lineSegments geometry={geo} material={edge} />
          {hover === `${gx},${gy}` && (
            <Html position={[0, 0.4, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
              <div className="plot-tag">Open plot: your room could land here</div>
            </Html>
          )}
        </group>
      ))}
    </>
  );
}
