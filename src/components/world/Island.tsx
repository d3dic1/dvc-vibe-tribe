"use client";
import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, type ThreeEvent } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { CELL, HALF, MAINFRAME, TIER, towerHeight, towerTiles, rng, clearEntrances, type Entrances } from "./layout";
import { PROP_CATALOG } from "@/lib/spec";
import { DECOR } from "./models";
import { Model, RoomProp } from "./Props";
import { Mailbox } from "./Moments";
import { windowMat } from "./materials";
import { NightLights } from "./NightLights";
import { Waterfall, type FallSide } from "./Waterfall";
import { drawScreen, floorTexture, signTexture } from "./textures";
import { sound } from "./audio";
import type { Prop } from "@/lib/spec";

export const GRASS = "#BFE5A6";
export const DIRT = "#E7BFA0";
export const ROCK = "#C9A7BF";

const rockMat = new THREE.MeshStandardMaterial({ color: ROCK, flatShading: true, roughness: 0.95 });
const rockMat2 = new THREE.MeshStandardMaterial({ color: "#B696B5", flatShading: true, roughness: 0.95 });
const dirtMat = new THREE.MeshStandardMaterial({ color: DIRT, roughness: 0.9 });
const grassMat = new THREE.MeshStandardMaterial({ color: GRASS, roughness: 0.9 });
const tierMats = ["#F3E3D3", "#EBD3D9"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));

/** The floating rock body every island shares: grass cap, earth slab, vote tiers, then a hanging rock. */
export function IslandBody({ seed, tiers = 1, width = HALF * 2, depth = HALF * 2, decor = true }: { seed: string; tiers?: number; width?: number; depth?: number; decor?: boolean }) {
  const r = useMemo(() => rng(seed), [seed]);
  const shape = useMemo(() => {
    const rr = rng(seed + "rock");
    return {
      rot: rr() * Math.PI,
      h: 3.2 + rr() * 1.6,
      lumps: Array.from({ length: 3 }, () => ({ x: (rr() - 0.5) * width * 0.5, z: (rr() - 0.5) * depth * 0.5, s: 0.9 + rr() * 0.9, h: 1.4 + rr() * 1.6 })),
      bits: Array.from({ length: 3 }, () => ({ a: rr() * Math.PI * 2, d: width * 0.5 + 0.8 + rr() * 1.2, y: -2 - rr() * 3, s: 0.25 + rr() * 0.35 })),
    };
  }, [seed, width, depth]);
  const rim = useMemo(() => {
    if (!decor) return [];
    const out: { url: string; x: number; z: number; s: number; ry: number; sway?: number }[] = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const side = Math.floor(r() * 4);
      const t = (r() - 0.5) * (width - 0.4);
      const edge = width / 2 - 0.12;
      const [x, z] = side === 0 ? [t, -edge] : side === 1 ? [edge, t] : side === 2 ? [t, edge] : [-edge, t];
      const pool = r() > 0.55 ? DECOR.flowers : r() > 0.4 ? DECOR.grass : r() > 0.5 ? DECOR.rocks : DECOR.mushrooms;
      out.push({ url: pool[Math.floor(r() * pool.length)], x, z, s: 0.28 + r() * 0.2, ry: r() * 6, sway: pool === DECOR.flowers || pool === DECOR.grass ? 0.14 : undefined });
    }
    return out;
  }, [decor, r, width]);
  const base = -0.75 - (tiers - 1) * TIER;
  const coneR = Math.min(width, depth) * 0.62;
  return (
    <group>
      <RoundedBox args={[width, 0.32, depth]} radius={0.12} smoothness={3} position-y={-0.16} material={grassMat} receiveShadow castShadow />
      <RoundedBox args={[width - 0.08, 0.5, depth - 0.08]} radius={0.1} smoothness={2} position-y={-0.52} material={dirtMat} receiveShadow castShadow />
      {Array.from({ length: tiers - 1 }, (_, i) => (
        <group key={i} position-y={-0.77 - TIER * (i + 0.5)}>
          <mesh material={tierMats[i % 2]} castShadow receiveShadow>
            <boxGeometry args={[width - 0.6, TIER - 0.06, depth - 0.6]} />
          </mesh>
          {/* a lit window on each tier so the tower reads as built, not stretched */}
          <mesh material={windowMat} position={[width / 2 - 0.29, 0, 0]}>
            <boxGeometry args={[0.02, 0.38, 0.5]} />
          </mesh>
          <mesh material={windowMat} position={[0, 0, depth / 2 - 0.29]}>
            <boxGeometry args={[0.5, 0.38, 0.02]} />
          </mesh>
        </group>
      ))}
      <mesh material={rockMat} position-y={base - shape.h / 2} rotation={[Math.PI, shape.rot, 0]} castShadow>
        <coneGeometry args={[coneR, shape.h, 7, 2]} />
      </mesh>
      {shape.lumps.map((l, i) => (
        <mesh key={i} material={i % 2 ? rockMat2 : rockMat} position={[l.x, base - (l.h * l.s) / 2 - 0.05, l.z]} rotation={[Math.PI, i, 0]} scale={l.s}>
          <coneGeometry args={[0.9, l.h, 5]} />
        </mesh>
      ))}
      {shape.bits.map((b, i) => (
        <mesh key={i} material={rockMat} position={[Math.cos(b.a) * b.d, base + b.y, Math.sin(b.a) * b.d]} scale={b.s}>
          <dodecahedronGeometry args={[1, 0]} />
        </mesh>
      ))}
      {rim.map((d, i) => (
        <Model key={i} url={d.url} size={d.s} position={[d.x, 0, d.z]} rotation-y={d.ry} shadow={false} sway={d.sway} />
      ))}
    </group>
  );
}

function Screen({ mode, text, accent }: { mode: string; text?: string; accent: string }) {
  const { tex, ctx } = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 192;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8; // stays crisp seen at an angle
    return { tex: t, ctx: c.getContext("2d")! };
  }, []);
  const frame = useRef(-1);
  useFrame(({ clock }) => {
    const f = Math.floor(clock.elapsedTime * 2);
    if (f === frame.current) return;
    frame.current = f;
    drawScreen(ctx, mode, text, accent, f);
    tex.needsUpdate = true;
  });
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={[0, 1.08, 0.318]}>
      <planeGeometry args={[0.66, 0.5]} />
      <meshBasicMaterial map={tex} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  );
}

/** The mainframe: the same cabinet in every room, the door to the owner's profile. */
function Mainframe({ room, onOpen, hot }: { room: PublicRoom; onOpen: () => void; hot: boolean }) {
  const accent = room.spec?.accent ?? "#FFB547";
  const ring = useRef<THREE.Mesh>(null);
  const body = useMemo(() => new THREE.MeshStandardMaterial({ color: new THREE.Color(accent).lerp(new THREE.Color("#FFF6EC"), 0.55), roughness: 0.6 }), [accent]);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: "#4B3F63", roughness: 0.6 }), []);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.5, depthWrite: false }), [accent]);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    const t = clock.elapsedTime;
    const s = 1 + ((t * 0.6) % 1) * 0.6;
    ring.current.scale.set(s, s, 1);
    glow.opacity = (hot ? 0.75 : 0.45) * (1 - ((t * 0.6) % 1));
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return;
    e.stopPropagation();
    onOpen();
  };
  return (
    <group
      position={[MAINFRAME.u - 2, 0, MAINFRAME.v - 2]}
      onClick={click}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => (document.body.style.cursor = "")}
      name="mainframe"
    >
      <RoundedBox args={[0.92, 1.6, 0.56]} radius={0.08} position-y={0.8} material={body} castShadow receiveShadow />
      {/* the cabinet front is at z 0.28; each layer stands clear of the one behind so they never flicker */}
      <mesh material={dark} position={[0, 1.08, 0.295]}>
        <boxGeometry args={[0.76, 0.6, 0.03]} />
      </mesh>
      <Screen mode={room.spec?.screen.mode ?? "text"} text={room.spec?.screen.text ?? room.profile.name.slice(0, 12)} accent={accent} />
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[-0.26 + i * 0.12, 0.45, 0.292]}>
          <boxGeometry args={[0.07, 0.07, 0.02]} />
          <meshBasicMaterial color={i === 1 ? accent : "#9DFFB0"} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0.3, 1.72, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 0.3]} />
        <meshStandardMaterial color="#4B3F63" />
      </mesh>
      <mesh position={[0.3, 1.9, 0]}>
        <sphereGeometry args={[0.05, 12, 12]} />
        <meshBasicMaterial color={accent} toneMapped={false} />
      </mesh>
      <mesh ref={ring} material={glow} rotation-x={-Math.PI / 2} position={[0, 0.03, 0.75]}>
        <ringGeometry args={[0.36, 0.46, 40]} />
      </mesh>
      {hot && (
        <Html position={[0, 2.25, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
          <div className="mf-tip">Open profile</div>
        </Html>
      )}
    </group>
  );
}

function Sign({ text, style, accent, flicker, gate }: { text: string; style: string; accent: string; flicker: boolean; gate: boolean }) {
  const map = useMemo(() => signTexture(text, style, accent), [text, style, accent]);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (!flicker || !mat.current) return;
    const t = clock.elapsedTime;
    mat.current.color.setScalar(Math.sin(t * 23) > 0.93 || (t % 7 > 6.7 && Math.sin(t * 40) > 0) ? 0.55 : 1);
  });
  return (
    // over a doorway it moves to the middle of the edge, so its posts frame the way in
    <group position={[gate ? 0 : -0.7, 0, -2.08]}>
      {[-0.85, 0.85].map((x) => (
        <mesh key={x} position={[x, 0.95, -0.02]} castShadow>
          <boxGeometry args={[0.07, 1.9, 0.07]} />
          <meshStandardMaterial color="#8C6A8A" />
        </mesh>
      ))}
      <mesh position={[0, 1.78, 0]} castShadow>
        <boxGeometry args={[1.95, 0.62, 0.06]} />
        <meshStandardMaterial color="#8C6A8A" />
      </mesh>
      <mesh position={[0, 1.78, 0.035]}>
        <planeGeometry args={[1.88, 0.58]} />
        <meshBasicMaterial ref={mat} map={map} toneMapped={false} transparent />
      </mesh>
      {gate && (
        // a gateway is read from both sides: from the room and from the bridge
        <mesh position={[0, 1.78, -0.035]} rotation-y={Math.PI}>
          <planeGeometry args={[1.88, 0.58]} />
          <meshBasicMaterial map={map} toneMapped={false} transparent />
        </mesh>
      )}
    </group>
  );
}

/** a doorway where a bridge lands on a walled edge: the gap in the wall, centred on the edge */
const DOOR = 1.4;
export type Doors = { n: boolean; w: boolean };
export type Fall = { side: FallSide; offset: number; seed: number };

function Walls({ back, tone, windowed, doors }: { back: string; tone: string; windowed?: boolean; doors: Doors }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: tone, roughness: 0.85 }), [tone]);
  const trim = useMemo(() => new THREE.MeshStandardMaterial({ color: new THREE.Color(tone).lerp(new THREE.Color("#5B4A6E"), 0.25), roughness: 0.8 }), [tone]);
  const H = 1.35;
  const along = back === "left" || back === "both"; // wall on the v = 0 edge
  const side = back === "right" || back === "both"; // wall on the u = 0 edge
  return (
    <group>
      {along && (
        <group position={[0, H / 2, -2.02]}>
          {(doors.n ? [-1, 1] : [0]).map((sd) => {
            const len = doors.n ? (4.04 - DOOR) / 2 : 4.04;
            const x = sd * (DOOR / 2 + len / 2);
            return (
              <group key={sd} position-x={x}>
                <mesh material={mat} castShadow receiveShadow>
                  <boxGeometry args={[len, H, 0.1]} />
                </mesh>
                <mesh material={trim} position-y={H / 2 + 0.03}>
                  <boxGeometry args={[len + 0.04, 0.07, 0.16]} />
                </mesh>
              </group>
            );
          })}
          {windowed && (
            <mesh material={windowMat} position={[doors.n ? -1.4 : -0.9, 0.12, 0.06]}>
              <boxGeometry args={[doors.n ? 0.6 : 0.9, 0.55, 0.02]} />
            </mesh>
          )}
        </group>
      )}
      {side && (
        <group position={[-2.02, H / 2, 0]}>
          {(doors.w ? [-1, 1] : [0]).map((sd) => {
            const len = doors.w ? (4.04 - DOOR) / 2 : 4.04;
            const z = sd * (DOOR / 2 + len / 2);
            return (
              <group key={sd} position-z={z}>
                <mesh material={mat} castShadow receiveShadow>
                  <boxGeometry args={[0.1, H, len]} />
                </mesh>
                <mesh material={trim} position-y={H / 2 + 0.03}>
                  <boxGeometry args={[0.16, 0.07, len + 0.04]} />
                </mesh>
              </group>
            );
          })}
          {windowed && !along && (
            <mesh material={windowMat} position={[0.06, 0.12, doors.w ? 1.4 : 0.4]}>
              <boxGeometry args={[0.02, 0.55, doors.w ? 0.6 : 0.9]} />
            </mesh>
          )}
        </group>
      )}
    </group>
  );
}

/**
 * The uploaded PNG as a paper diorama. It is drawn on the same isometric footprint the 3D
 * camera uses, so it is billboarded toward the camera and sized so its floor diamond lands on
 * the island's 4 x 4 floor. Clicking the painted mainframe opens the profile.
 */
const PNG_FLOOR_W = 4 * Math.SQRT2; // the floor diamond spans the room's diagonal
const PX = PNG_FLOOR_W / 1024;
function Standee({ url, onMainframe, onSelect }: { url: string; onMainframe: () => void; onSelect: (p: THREE.Vector3) => void }) {
  const tex = useLoader(THREE.TextureLoader, url);
  tex.colorSpace = THREE.SRGBColorSpace;
  const ref = useRef<THREE.Mesh>(null);
  const alpha = useMemo(() => {
    const img = tex.image as HTMLImageElement | undefined;
    if (!img) return null;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 256, 256);
    return g.getImageData(0, 0, 256, 256).data;
  }, [tex]);
  const tmp = useMemo(() => ({ c: new THREE.Vector3(), up: new THREE.Vector3(), to: new THREE.Vector3(), q: new THREE.Quaternion() }), []);
  useFrame(({ camera }) => {
    const m = ref.current;
    if (!m || !m.parent) return;
    // island centre in world space
    m.parent.getWorldPosition(tmp.c);
    tmp.to.copy(camera.position).sub(tmp.c);
    const D = tmp.to.length();
    tmp.to.normalize();
    const pull = Math.min(3, D * 0.3); // stand in front of the island so the ground never clips it
    const k = (D - pull) / D;
    tmp.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    // put the diamond's centre (512, 704) on the floor centre
    const world = tmp.c.clone().addScaledVector(tmp.to, pull).addScaledVector(tmp.up, 192 * PX * k);
    m.parent.worldToLocal(world);
    m.position.copy(world);
    m.parent.getWorldQuaternion(tmp.q);
    m.quaternion.copy(tmp.q.invert().multiply(camera.quaternion));
    m.scale.setScalar(k);
  });
  return (
    <mesh
      ref={ref}
      renderOrder={2}
      onClick={(e) => {
        if (e.delta > 8 || !e.uv) return;
        const x = e.uv.x * 1024;
        const y = (1 - e.uv.y) * 1024;
        if (alpha) {
          const i = (Math.floor((y / 1024) * 255) * 256 + Math.floor((x / 1024) * 255)) * 4 + 3;
          if (alpha[i] < 12) return; // see-through: let the click reach what is behind
        }
        e.stopPropagation();
        const h = { x: 800, y: 525, w: 95, h: 155 };
        if (x > h.x - 30 && x < h.x + h.w + 30 && y > h.y - 30 && y < h.y + h.h + 30) onMainframe();
        else onSelect(e.point.clone());
      }}
    >
      <planeGeometry args={[PNG_FLOOR_W, PNG_FLOOR_W]} />
      <meshBasicMaterial map={tex} transparent alphaTest={0.06} toneMapped={false} />
    </mesh>
  );
}

function Motions({ motions, accent }: { motions: string[]; accent: string }) {
  const orbit = useRef<THREE.Mesh>(null);
  const signal = useRef<THREE.Mesh>(null);
  const steam = useRef<THREE.Group>(null);
  const pulse = useRef<THREE.Mesh>(null);
  const sigMat = useMemo(() => new THREE.MeshBasicMaterial({ color: accent, transparent: true, side: THREE.DoubleSide, depthWrite: false }), [accent]);
  const pulseMat = useMemo(() => new THREE.MeshBasicMaterial({ color: accent, transparent: true, depthWrite: false }), [accent]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (orbit.current) orbit.current.position.set(Math.cos(t * 0.8) * 2.6, 2.6 + Math.sin(t * 1.6) * 0.2, Math.sin(t * 0.8) * 2.6);
    if (signal.current) {
      const p = (t * 0.5) % 1;
      signal.current.scale.setScalar(0.4 + p * 2.2);
      sigMat.opacity = 0.7 * (1 - p);
    }
    if (steam.current)
      steam.current.children.forEach((c, i) => {
        const p = (t * 0.35 + i / 3) % 1;
        c.position.set(Math.sin(p * 6 + i) * 0.08, 1.75 + p * 1.1, 0);
        c.scale.setScalar(0.08 + p * 0.16);
        ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - p);
      });
    if (pulse.current) pulseMat.opacity = 0.12 + 0.12 * Math.sin(t * 2.2);
  });
  const mf: [number, number, number] = [MAINFRAME.u - 2, 0, MAINFRAME.v - 2];
  return (
    <>
      {motions.includes("orbit") && (
        <mesh ref={orbit}>
          <icosahedronGeometry args={[0.16, 1]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
      )}
      {motions.includes("signal") && (
        <mesh ref={signal} material={sigMat} position={[mf[0] + 0.3, 1.95, mf[2]]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.3, 0.36, 40]} />
        </mesh>
      )}
      {motions.includes("steam") && (
        <group ref={steam} position={mf}>
          {[0, 1, 2].map((i) => (
            <mesh key={i}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshBasicMaterial color="#FFFFFF" transparent depthWrite={false} />
            </mesh>
          ))}
        </group>
      )}
      {motions.includes("pulse") && (
        <mesh ref={pulse} material={pulseMat} rotation-x={-Math.PI / 2} position-y={0.025}>
          <ringGeometry args={[1.85, 2.0, 4, 1, Math.PI / 4]} />
        </mesh>
      )}
      {motions.includes("onair") && <OnAir />}
    </>
  );
}

function OnAir() {
  const ref = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => ref.current && (ref.current.opacity = Math.sin(clock.elapsedTime * 3) > 0 ? 1 : 0.25));
  return (
    <mesh position={[0.45, 2.2, -2.08]}>
      <sphereGeometry args={[0.09, 14, 12]} />
      <meshBasicMaterial ref={ref} color="#FF5A6E" transparent toneMapped={false} />
    </mesh>
  );
}

/** a launch's light; every boost from a visitor makes it taller and a little wider */
function Beacon({ accent, boosts = 0 }: { accent: string; boosts?: number }) {
  const grow = Math.min(1.8, Math.log2(1 + boosts) * 0.35);
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { col: { value: new THREE.Color(accent).lerp(new THREE.Color("#FFF1C2"), 0.4) }, t: { value: 0 }, fade: { value: 1 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform vec3 col; uniform float t; uniform float fade; void main(){ float a = fade * smoothstep(0.0, 0.08, vUv.y) * (1.0 - vUv.y) * (0.5 + 0.15 * sin(t * 2.0 + vUv.y * 12.0)); gl_FragColor = vec4(col * a, a); }`,
      }),
    [accent],
  );
  const wp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock, camera }) => {
    mat.uniforms.t.value = clock.elapsedTime;
    if (!ref.current) return;
    ref.current.rotation.y = clock.elapsedTime * 0.3;
    // fade out as you come close so the light never blinds the room view
    ref.current.getWorldPosition(wp);
    const d = Math.hypot(camera.position.x - wp.x, camera.position.z - wp.z);
    mat.uniforms.fade.value = THREE.MathUtils.smoothstep(d, 10, 30);
  });
  return (
    <mesh ref={ref} material={mat} position-y={2.5 + 14 * (1 + grow)} scale={[1 + grow * 0.5, 1 + grow, 1 + grow * 0.5]}>
      <cylinderGeometry args={[0.3, 0.55, 28, 16, 1, true]} />
    </mesh>
  );
}

function NewFlag({ accent }: { accent: string }) {
  const flag = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => flag.current && (flag.current.rotation.y = Math.sin(clock.elapsedTime * 3) * 0.25));
  return (
    <group position={[1.95, 0, 1.95]}>
      <mesh position-y={0.9}>
        <cylinderGeometry args={[0.025, 0.025, 1.8]} />
        <meshStandardMaterial color="#8C6A8A" />
      </mesh>
      <mesh ref={flag} position={[0, 1.6, 0]}>
        <planeGeometry args={[0.6, 0.36]} />
        <meshStandardMaterial color={accent} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

type IslandProps = {
  room: PublicRoom;
  hovered: boolean;
  focused: boolean;
  dimmed: boolean;
  isNew: boolean;
  near: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string, point: THREE.Vector3 | null) => void;
  onMainframe: (id: string) => void;
  showLabel: boolean;
  /** edges where a bridge lands, so the walls there get a doorway */
  doors: Doors;
  /** every bridged edge, kept clear of furniture */
  entrances: Entrances;
  /** a spring pouring off one open edge, on some islands */
  fall?: Fall | null;
  /** true or false when the owner has set opening hours */
  open?: boolean;
  /** set while an owner watches their agent's draft: each new value builds the changes in, piece by piece */
  build?: number;
  /** a newly approved island: it rises out of the cloud sea while everyone watches */
  rise?: boolean;
};

/* ---------- a sidewalk sign: lit "Open" while the owner is around ---------- */

const boardTex = new Map<string, THREE.Texture>();
function boardTexture(open: boolean) {
  const key = open ? "open" : "closed";
  const hit = boardTex.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 160;
  const g = c.getContext("2d")!;
  g.fillStyle = open ? "#2D2346" : "#EDE6DC";
  g.beginPath();
  g.roundRect(6, 6, 244, 148, 22);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = open ? "#8DF0C4" : "#B8AEC6";
  g.beginPath();
  g.roundRect(20, 20, 216, 120, 16);
  g.stroke();
  g.fillStyle = open ? "#8DF0C4" : "#8A7FA6";
  g.font = "800 64px 'Shantell Sans', system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(open ? "Open" : "Closed", 128, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  boardTex.set(key, t);
  return t;
}

export const BOARD = { u: 3.72, v: 1.5 };

/* ---------- the owner is asleep: their lights are off and z's drift up from the room ---------- */

let zTex: THREE.CanvasTexture | null = null;
function zTexture() {
  if (zTex) return zTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.font = "bold 52px 'Shantell Sans', system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 8;
  g.strokeStyle = "#2D2346";
  g.strokeText("z", 32, 34);
  g.fillStyle = "#E9E4FF";
  g.fillText("z", 32, 34);
  zTex = new THREE.CanvasTexture(c);
  return zTex;
}
const zMat = () => new THREE.SpriteMaterial({ map: zTexture(), transparent: true, depthWrite: false });

function Sleeping() {
  const zs = useRef<(THREE.Sprite | null)[]>([]);
  const mats = useMemo(() => [zMat(), zMat(), zMat()], []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    zs.current.forEach((z, i) => {
      if (!z) return;
      // each z rises and sways, growing as it goes, then fades and starts again
      const u = (t * 0.28 + i / 3) % 1;
      z.position.set(0.5 + Math.sin(u * 5 + i) * 0.22 + u * 0.35, 1.1 + u * 1.6, -0.5 - u * 0.3);
      z.scale.setScalar(0.22 + u * 0.32);
      mats[i].opacity = Math.min(1, u * 5) * (1 - u) * 1.4;
    });
  });
  return (
    <group>
      {mats.map((m, i) => (
        <sprite key={i} ref={(el) => void (zs.current[i] = el)} material={m} renderOrder={5} />
      ))}
    </group>
  );
}

function OpenBoard({ open }: { open: boolean }) {
  const glow = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (glow.current) glow.current.emissiveIntensity = open ? 0.9 + Math.sin(clock.elapsedTime * 2.2) * 0.12 : 0;
  });
  const tex = useMemo(() => boardTexture(open), [open]);
  const [x, z] = [(BOARD.u - 2) * 1, (BOARD.v - 2) * 1];
  return (
    <group position={[x, 0, z]} rotation-y={Math.PI / 4}>
      {/* two leaning boards and a hinge: an A-frame */}
      <group rotation-x={-0.22} position={[0, 0, 0.09]}>
        <mesh position={[0, 0.3, 0]} castShadow>
          <boxGeometry args={[0.5, 0.5, 0.03]} />
          <meshStandardMaterial color="#7A5238" />
        </mesh>
        <mesh position={[0, 0.32, 0.017]}>
          <planeGeometry args={[0.44, 0.28]} />
          <meshStandardMaterial ref={glow} map={tex} emissiveMap={tex} emissive="#FFFFFF" emissiveIntensity={0} />
        </mesh>
      </group>
      <mesh position={[0, 0.3, -0.09]} rotation-x={0.22} castShadow>
        <boxGeometry args={[0.5, 0.5, 0.03]} />
        <meshStandardMaterial color="#6A4630" />
      </mesh>
    </group>
  );
}

/**
 * One piece of a room being built: it waits its turn, then drops in from above and lands with a little
 * squash (furniture), or grows up out of the floor (walls). With no delay it is simply there.
 */
function Drop({ delay, kind = "drop", sfx = "pluck", children }: { delay: number; kind?: "drop" | "grow"; sfx?: "pluck" | "chime" | null; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const st = useRef({ delay, t0: -1, done: delay < 0 });
  useFrame(({ clock }) => {
    const el = g.current;
    const s = st.current;
    if (!el || s.done) return;
    if (s.t0 < 0) s.t0 = clock.elapsedTime;
    const u = (clock.elapsedTime - s.t0 - s.delay) / (kind === "drop" ? 0.5 : 0.7);
    el.visible = u > 0;
    const k = THREE.MathUtils.clamp(u, 0, 1);
    if (kind === "drop") {
      // fall, then squash on landing
      el.position.y = 2.6 * (1 - k) * (1 - k);
      const squash = Math.sin(Math.PI * THREE.MathUtils.clamp((k - 0.78) / 0.22, 0, 1)) * 0.2;
      el.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    } else {
      // ease out with a small overshoot
      const c = 1.6;
      const e = 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
      el.scale.set(1, Math.max(0.001, e), 1);
    }
    if (u >= 1) {
      s.done = true;
      el.position.y = 0;
      el.scale.set(1, 1, 1);
      if (sfx) sound.play(sfx, sfx === "chime" ? 0.35 : 0.2);
    }
  });
  return (
    <group ref={g} visible={delay < 0}>
      {children}
    </group>
  );
}

/** stable names for props, so a new draft only rebuilds what changed */
function propKeys(props: Prop[]) {
  const seen = new Map<string, number>();
  return props.map((p) => {
    const k = `${p.kind}:${p.u.toFixed(2)}:${p.v.toFixed(2)}:${p.color ?? ""}:${p.flip ? 1 : 0}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return `${k}#${n}`;
  });
}

export const RoomIsland = memo(function RoomIsland({ room, hovered, focused, isNew, near, onHover, onSelect, onMainframe, showLabel, open, doors, entrances, fall, build, rise }: IslandProps) {
  const spec = room.spec;
  const accent = spec?.accent ?? "#FFB547";
  const lift = useRef<THREE.Group>(null);
  const rising = useRef(Boolean(rise));
  const tiles = towerTiles(room.net);
  const top = towerHeight(room.net);
  const floor = useMemo(() => (spec ? floorTexture(spec.floor.pattern, spec.floor.tone) : null), [spec]);
  const bob = useMemo(() => rng(room.id)() * Math.PI * 2, [room.id]);
  useFrame(({ clock }, dt) => {
    const g = lift.current;
    if (!g) return;
    const target = top + (hovered && !focused ? 0.32 : 0) + Math.sin(clock.elapsedTime * 0.6 + bob) * 0.04;
    if (rising.current && g.position.y === top) g.position.y = top - 18;
    g.position.y += (target - g.position.y) * Math.min(1, dt * (rising.current ? 0.85 : 8));
    if (rising.current && Math.abs(target - g.position.y) < 0.05) rising.current = false;
  });
  const props = useMemo(() => clearEntrances(spec?.props ?? [], entrances, (k) => PROP_CATALOG[k as keyof typeof PROP_CATALOG]?.footprint ?? [0.5, 0.5]), [spec, entrances]);
  const keys = useMemo(() => propKeys(props), [props]);
  const wallsKey = spec ? `walls:${spec.walls.back}:${spec.walls.tone}:${spec.walls.window ? 1 : 0}` : "walls";
  const signKey = spec?.sign ? `sign:${spec.sign.text}:${spec.sign.style}` : "sign";
  // what was already standing before this build, and how long the build takes
  const built = useRef<Set<string> | null>(null);
  const plan = useMemo(() => {
    const before = built.current;
    const all = [wallsKey, signKey, ...keys];
    built.current = new Set(all);
    if (!build) return null;
    const delays = new Map<string, number>();
    const start = before ? 0.3 : rise ? 3.4 : 1.7;
    let n = 0;
    all.forEach((k) => {
      if (!before || !before.has(k)) delays.set(k, start + n++ * 0.3);
    });
    if (delays.has(wallsKey)) delays.set(wallsKey, before ? 0.1 : rise ? 2.8 : 1.1);
    return { first: !before, delays, end: start + n * 0.3 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [build, keys, wallsKey, signKey]);
  const hasTable = (u: number, v: number) => props.some((p) => (p.kind === "desk" || p.kind === "table" || p.kind === "counter") && Math.hypot(p.u - u, p.v - v) < 0.75);
  const imageUrl = room.hasImage ? `/api/rooms/image/${room.versionId}` : null;
  return (
    <group position={[room.gx * CELL, 0, room.gy * CELL]}>
      <group ref={lift} position-y={top}>
        <group
          onPointerOver={(e) => {
            if (e.pointerType !== "mouse") return;
            e.stopPropagation();
            onHover(room.id);
          }}
          onPointerOut={(e) => {
            if (e.pointerType !== "mouse") return;
            onHover(null);
          }}
          onClick={(e) => {
            if (e.delta > 8) return;
            e.stopPropagation();
            onSelect(room.id, e.point.clone());
          }}
        >
          <IslandBody seed={room.id} tiers={tiles} />
          <mesh rotation-x={-Math.PI / 2} position-y={0.012} receiveShadow>
            <planeGeometry args={[4, 4]} />
            <meshStandardMaterial map={floor ?? undefined} color={floor ? "#FFFFFF" : "#F4EBDD"} roughness={0.9} />
          </mesh>
          {spec && (
            <Drop key={wallsKey} delay={plan?.delays.get(wallsKey) ?? -1} kind="grow" sfx={null}>
              <Walls back={spec.walls.back} tone={spec.walls.tone} windowed={spec.walls.window} doors={doors} />
            </Drop>
          )}
          {spec?.sign && (
            <Drop key={signKey} delay={plan?.delays.get(signKey) ?? -1}>
              <Sign text={spec.sign.text} style={spec.sign.style} accent={accent} flicker={Boolean(spec.motion?.includes("flicker"))} gate={doors.n} />
            </Drop>
          )}
          {imageUrl
            ? null
            : props.map((p, i) => (
                <Drop key={keys[i]} delay={plan?.delays.get(keys[i]) ?? -1}>
                  <RoomProp prop={p} accent={accent} onTable={hasTable(p.u, p.v) && ["monitor", "laptop", "coffee", "radio", "books", "phone", "bottle"].includes(p.kind)} />
                </Drop>
              ))}
        </group>
        {imageUrl ? (
          <Standee url={imageUrl} onMainframe={() => onMainframe(room.id)} onSelect={(p) => onSelect(room.id, p)} />
        ) : (
          <Drop key="mf" delay={plan?.first ? plan.end + 0.2 : -1} sfx="chime">
            <Mainframe room={room} onOpen={() => onMainframe(room.id)} hot={near || hovered} />
          </Drop>
        )}
        <NightLights props={imageUrl ? [] : props} accent={accent} asleep={open === false} />
        {open === false && <Sleeping />}
        {fall && <Waterfall side={fall.side} offset={fall.offset} seed={fall.seed} length={top + 11} />}
        <Mailbox room={room} accent={accent} />
        {open !== undefined && <OpenBoard open={open} />}
        {spec?.motion && <Motions motions={spec.motion} accent={accent} />}
        {room.beacon && <Beacon accent={accent} boosts={room.beacon.boosts} />}
        {isNew && <NewFlag accent={accent} />}
        {showLabel && (
          <Html position={[0, 3.3, 0]} center zIndexRange={[30, 0]} style={{ pointerEvents: "none" }}>
            <div className="isle-tag">
              <b>{room.profile.name}</b>
              <span>{room.profile.category}</span>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
});
