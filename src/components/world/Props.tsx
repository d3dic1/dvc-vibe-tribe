"use client";
import { useMemo, useRef } from "react";
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { Prop } from "@/lib/spec";
import { PROP_MODELS } from "./models";
import { windAt } from "./fx";

/**
 * Leans its children with the breeze, pivoting at the base. `amount` is the lean in radians at a
 * full gust; each one gets its own phase from where it stands so a row of trees ripples, not marches.
 */
export function Sway({ amount, children }: { amount: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const phase = useRef<number | null>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    if (phase.current === null) {
      const p = g.getWorldPosition(new THREE.Vector3());
      phase.current = p.x * 0.37 + p.z * 0.23;
    }
    const t = clock.elapsedTime;
    // the gust arrives a beat later the further east it stands
    const w = windAt(t - phase.current * 0.25);
    const ph = phase.current;
    g.rotation.z = -amount * (w * 0.7 + Math.sin(t * 2.1 + ph) * (0.15 + w * 0.3));
    g.rotation.x = amount * Math.sin(t * 1.6 + ph * 1.7) * (0.12 + w * 0.25);
  });
  return <group ref={ref}>{children}</group>;
}

/** A Kenney model, centred on its footprint, standing on y = 0 and scaled so its longest side is `size`. */
export function Model({ url, size, tint, shadow = true, sway, ...rest }: { url: string; size: number; tint?: string; shadow?: boolean; sway?: number } & Omit<ThreeElements["group"], "children">) {
  const gltf = useGLTF(url);
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(o);
    const dims = box.getSize(new THREE.Vector3());
    const s = size / Math.max(dims.x, dims.y, dims.z, 1e-3);
    o.scale.setScalar(s);
    o.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
    let biggest: THREE.Mesh | null = null;
    let area = 0;
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) {
        const mesh = m as THREE.Mesh;
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        const b = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());
        if (b.x * b.z > area) {
          area = b.x * b.z;
          biggest = mesh;
        }
      }
    });
    if (tint && biggest) {
      const mesh = biggest as THREE.Mesh;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      mat.color.set(tint);
      mesh.material = mat;
    }
    const wrap = new THREE.Group();
    wrap.add(o);
    return wrap;
  }, [gltf, size, tint, shadow]);
  return (
    <group {...rest}>
      {sway ? (
        <Sway amount={sway}>
          <primitive object={obj} />
        </Sway>
      ) : (
        <primitive object={obj} />
      )}
    </group>
  );
}

const std = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

/** Props Kenney has no model for, built from a handful of primitives in the same chunky style. */
function Custom({ kind, color, accent }: { kind: string; color?: string; accent: string }) {
  const c = color ?? accent;
  const ref = useRef<THREE.Group>(null);
  const mats = useMemo(
    () => ({
      body: std(c),
      dark: std("#4B3F63"),
      light: std("#FFF6EC"),
      metal: std("#B8B3C8", { metalness: 0.4, roughness: 0.4 }),
      glow: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4 }),
    }),
    [c],
  );
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime;
    if (kind === "globe") g.children[2].rotation.y = t * 0.6;
    if (kind === "rocket") g.children[0].position.y = 0.1 + Math.sin(t * 2) * 0.04;
    if (kind === "server") g.children.forEach((ch, i) => i > 0 && ((ch as THREE.Mesh).visible = Math.sin(t * 3 + i * 1.7) > -0.2));
    if (kind === "clock") g.children[2].rotation.z = -t;
  });
  switch (kind) {
    case "camera":
      return (
        <group ref={ref}>
          {[0, 2.1, 4.2].map((a) => (
            <mesh key={a} material={mats.dark} position={[Math.sin(a) * 0.18, 0.4, Math.cos(a) * 0.18]} rotation={[Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35]} castShadow>
              <cylinderGeometry args={[0.025, 0.025, 0.85]} />
            </mesh>
          ))}
          <mesh material={mats.body} position={[0, 0.92, 0]} castShadow>
            <boxGeometry args={[0.32, 0.26, 0.42]} />
          </mesh>
          <mesh material={mats.dark} position={[0, 0.92, 0.28]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.1, 0.12, 0.16, 16]} />
          </mesh>
          <mesh material={mats.glow} position={[0.1, 1.08, -0.1]}>
            <sphereGeometry args={[0.035]} />
          </mesh>
        </group>
      );
    case "mic":
      return (
        <group ref={ref}>
          <mesh material={mats.dark} position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.18, 0.2, 0.04, 16]} />
          </mesh>
          <mesh material={mats.metal} position={[0, 0.55, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 1.05]} />
          </mesh>
          <mesh material={mats.body} position={[0, 1.12, 0.04]} castShadow>
            <capsuleGeometry args={[0.07, 0.12, 6, 12]} />
          </mesh>
        </group>
      );
    case "rocket":
      return (
        <group ref={ref}>
          <group>
            <mesh material={mats.light} position={[0, 0.75, 0]} castShadow>
              <cylinderGeometry args={[0.2, 0.24, 0.9, 16]} />
            </mesh>
            <mesh material={mats.body} position={[0, 1.38, 0]} castShadow>
              <coneGeometry args={[0.2, 0.42, 16]} />
            </mesh>
            {[0, 2.1, 4.2].map((a) => (
              <mesh key={a} material={mats.body} position={[Math.sin(a) * 0.24, 0.42, Math.cos(a) * 0.24]} rotation-y={a}>
                <boxGeometry args={[0.04, 0.3, 0.22]} />
              </mesh>
            ))}
            <mesh material={mats.glow} position={[0, 0.88, 0.2]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[0.07, 0.07, 0.03, 16]} />
            </mesh>
          </group>
          <mesh material={mats.dark} position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.42, 0.46, 0.12, 6]} />
          </mesh>
        </group>
      );
    case "dumbbells":
      return (
        <group ref={ref}>
          <mesh material={mats.dark} position={[0, 0.3, 0]} castShadow>
            <boxGeometry args={[0.9, 0.06, 0.32]} />
          </mesh>
          {[-0.3, 0, 0.3].map((x) => (
            <group key={x} position={[x, 0.42, 0]}>
              <mesh material={mats.metal} rotation-x={Math.PI / 2}>
                <cylinderGeometry args={[0.025, 0.025, 0.34]} />
              </mesh>
              {[-0.13, 0.13].map((z) => (
                <mesh key={z} material={mats.body} position={[0, 0, z]} rotation-x={Math.PI / 2}>
                  <cylinderGeometry args={[0.08, 0.08, 0.07, 12]} />
                </mesh>
              ))}
            </group>
          ))}
          {[-0.38, 0.38].map((x) => (
            <mesh key={x} material={mats.dark} position={[x, 0.15, 0]}>
              <boxGeometry args={[0.05, 0.3, 0.28]} />
            </mesh>
          ))}
        </group>
      );
    case "bottle":
      return (
        <group ref={ref}>
          <mesh material={mats.body} position={[0, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.09, 0.09, 0.4, 14]} />
          </mesh>
          <mesh material={mats.light} position={[0, 0.44, 0]}>
            <cylinderGeometry args={[0.05, 0.07, 0.08, 14]} />
          </mesh>
        </group>
      );
    case "phone":
      return (
        <group ref={ref}>
          <mesh material={mats.body} position={[0, 0.06, 0]} castShadow>
            <boxGeometry args={[0.34, 0.12, 0.26]} />
          </mesh>
          <mesh material={mats.dark} position={[0, 0.16, 0]} rotation-z={Math.PI / 2}>
            <capsuleGeometry args={[0.04, 0.24, 4, 8]} />
          </mesh>
        </group>
      );
    case "clock":
      return (
        <group ref={ref}>
          <mesh material={mats.dark} position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.03, 0.05, 1]} />
          </mesh>
          <mesh material={mats.body} position={[0, 1.15, 0]} rotation-x={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.28, 0.28, 0.08, 24]} />
          </mesh>
          <mesh material={mats.dark} position={[0, 1.15, 0.05]}>
            <boxGeometry args={[0.03, 0.22, 0.02]} />
          </mesh>
          <mesh material={mats.light} position={[0, 1.15, 0.045]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.23, 0.23, 0.01, 24]} />
          </mesh>
        </group>
      );
    case "easel":
      return (
        <group ref={ref}>
          {[-0.25, 0.25].map((x) => (
            <mesh key={x} material={mats.dark} position={[x, 0.65, 0]} rotation-z={x > 0 ? -0.12 : 0.12}>
              <boxGeometry args={[0.04, 1.3, 0.04]} />
            </mesh>
          ))}
          <mesh material={mats.dark} position={[0, 0.6, -0.25]} rotation-x={0.35}>
            <boxGeometry args={[0.04, 1.2, 0.04]} />
          </mesh>
          <mesh material={mats.light} position={[0, 0.95, 0.04]} rotation-x={-0.1} castShadow>
            <boxGeometry args={[0.72, 0.56, 0.03]} />
          </mesh>
          <mesh material={mats.body} position={[-0.08, 0.98, 0.06]} rotation-x={-0.1}>
            <circleGeometry args={[0.16, 20]} />
          </mesh>
        </group>
      );
    case "server":
      return (
        <group ref={ref}>
          <mesh material={mats.dark} position={[0, 0.7, 0]} castShadow>
            <boxGeometry args={[0.55, 1.4, 0.55]} />
          </mesh>
          {Array.from({ length: 6 }, (_, i) => (
            <mesh key={i} material={i % 2 ? mats.glow : new THREE.MeshStandardMaterial({ color: "#9DFFB0", emissive: "#9DFFB0", emissiveIntensity: 1.2 })} position={[0.18 - (i % 3) * 0.08, 0.3 + Math.floor(i / 2) * 0.35, 0.28]}>
              <boxGeometry args={[0.04, 0.04, 0.01]} />
            </mesh>
          ))}
        </group>
      );
    case "globe":
      return (
        <group ref={ref}>
          <mesh material={mats.dark} position={[0, 0.4, 0]}>
            <cylinderGeometry args={[0.03, 0.12, 0.8]} />
          </mesh>
          <mesh material={mats.metal} position={[0, 0.95, 0]} rotation-z={0.4}>
            <torusGeometry args={[0.3, 0.015, 6, 32, Math.PI]} />
          </mesh>
          <mesh material={mats.body} position={[0, 0.95, 0]} castShadow>
            <icosahedronGeometry args={[0.26, 2]} />
          </mesh>
        </group>
      );
    case "scroll":
      return (
        <group ref={ref}>
          <mesh material={mats.dark} position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.06, 0.12, 1]} />
          </mesh>
          <mesh material={mats.light} position={[0, 1.03, 0]} rotation-x={-0.5} castShadow>
            <boxGeometry args={[0.62, 0.02, 0.4]} />
          </mesh>
          {[-0.33, 0.33].map((x) => (
            <mesh key={x} material={mats.body} position={[x, 1.03, 0]} rotation-x={-0.5}>
              <cylinderGeometry args={[0.04, 0.04, 0.44]} />
            </mesh>
          ))}
        </group>
      );
    default:
      return (
        <mesh material={mats.body} position={[0, 0.25, 0]} castShadow>
          <boxGeometry args={[0.5, 0.5, 0.5]} />
        </mesh>
      );
  }
}

/** One prop from a room spec. Props face away from the closer back wall unless flipped. */
/** how far each living prop leans in a full gust: trees bend from the trunk, pot plants barely */
const SWAY: Partial<Record<string, number>> = { tree: 0.04, bush: 0.05, plant: 0.025 };

export function RoomProp({ prop, accent, onTable }: { prop: Prop; accent: string; onTable: boolean }) {
  const model = PROP_MODELS[prop.kind];
  // back walls run along u = 0 (x) and v = 0 (z); face away from the nearer one
  let rot = prop.u < prop.v ? Math.PI / 2 : 0;
  if (prop.flip) rot = rot === 0 ? Math.PI / 2 : 0;
  const y = onTable && model?.y ? model.y : 0;
  return (
    <group position={[prop.u - 2, y, prop.v - 2]} rotation-y={rot}>
      {model ? (
        <Model url={model.url} size={model.size} tint={model.tint ? (prop.color ?? accent) : undefined} sway={SWAY[prop.kind]} />
      ) : (
        <Custom kind={prop.kind} color={prop.color} accent={accent} />
      )}
    </group>
  );
}
