"use client";
import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { skyMat, seaMat, seaFloorMat, driftMat, birdMat } from "./Sky";
import { windowMat } from "./materials";
import { PLAZA_CENTER, rng } from "./layout";
import { atmo, type TimeMode } from "./fx";
import { sound } from "./audio";

/**
 * The sky follows the visitor's own clock: sunrise, a clear midday, golden hour, dusk, then a starry
 * night where windows and lamps glow and fireflies drift over the islands. Rain greys it all down.
 */

type Look = {
  top: string;
  mid: string;
  low: string;
  glow: string;
  glowDir: [number, number, number];
  disc: number;
  light: string;
  lightI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  cloud: string;
  cloudGlow: string;
  cloudGlowI: number;
  night: number;
  bird: string;
};

const NIGHT: Look = {
  top: "#0F1230",
  mid: "#25265A",
  low: "#3E3770",
  glow: "#DCE6FF",
  glowDir: [-0.55, 0.42, -0.72],
  disc: 1.6,
  light: "#A9B8FF",
  lightI: 0.6,
  hemiSky: "#7277C0",
  hemiGround: "#2A2346",
  hemiI: 0.85,
  cloud: "#9A93CF",
  cloudGlow: "#3A3274",
  cloudGlowI: 0.55,
  night: 1,
  bird: "#2A2346",
};
const DAWN: Look = {
  top: "#8FA5E8",
  mid: "#F9C7C1",
  low: "#F6D6D9",
  glow: "#FFE2A8",
  glowDir: [-0.78, 0.16, -0.6],
  disc: 0,
  light: "#FFE3C2",
  lightI: 2.1,
  hemiSky: "#FFF4F6",
  hemiGround: "#D9C8EE",
  hemiI: 1.55,
  cloud: "#FFFFFF",
  cloudGlow: "#FFD9E2",
  cloudGlowI: 0.55,
  night: 0,
  bird: "#5E4C7A",
};
const DAY: Look = {
  top: "#5E9BEE",
  mid: "#B5D6F7",
  low: "#E2ECF8",
  glow: "#FFF6D8",
  glowDir: [-0.5, 0.62, -0.6],
  disc: 0.4,
  light: "#FFF6E8",
  lightI: 2.45,
  hemiSky: "#F6FAFF",
  hemiGround: "#D3DAEA",
  hemiI: 1.6,
  cloud: "#FFFFFF",
  cloudGlow: "#EEF3FF",
  cloudGlowI: 0.5,
  night: 0,
  bird: "#4B4366",
};
const GOLDEN: Look = {
  top: "#6E73C9",
  mid: "#FFB283",
  low: "#FFD0AA",
  glow: "#FFB050",
  glowDir: [-0.82, 0.1, -0.56],
  disc: 0.7,
  light: "#FFC086",
  lightI: 2.05,
  hemiSky: "#FFE4CF",
  hemiGround: "#C6AEDD",
  hemiI: 1.4,
  cloud: "#FFF4EC",
  cloudGlow: "#FFC39E",
  cloudGlowI: 0.62,
  night: 0.1,
  bird: "#4A3352",
};
const DUSK: Look = {
  top: "#33367F",
  mid: "#C486B2",
  low: "#E5A4B5",
  glow: "#FF9A88",
  glowDir: [-0.84, 0.04, -0.54],
  disc: 0.3,
  light: "#E7A6C4",
  lightI: 1.15,
  hemiSky: "#C8B5EA",
  hemiGround: "#5E4C7A",
  hemiI: 1.1,
  cloud: "#EBC8DD",
  cloudGlow: "#B9799F",
  cloudGlowI: 0.5,
  night: 0.6,
  bird: "#3A2C52",
};
const RAIN: Partial<Look> = { top: "#7C819F", mid: "#ABA9BE", low: "#C3C0CF", glow: "#E6E4EE", cloud: "#DDDBE6", cloudGlow: "#B8B5C8" };

/** hour of day -> look, with soft blends between them */
const KEYS: [number, Look][] = [
  [0, NIGHT],
  [4.6, NIGHT],
  [6.4, DAWN],
  [9.2, DAY],
  [15.6, DAY],
  [18.1, GOLDEN],
  [19.8, DUSK],
  [21.3, NIGHT],
  [24, NIGHT],
];
const FIXED: Record<Exclude<TimeMode, "live">, number> = { dawn: 6.6, day: 12, golden: 18.1, night: 23 };

export function hourFor(mode: TimeMode) {
  if (mode !== "live") return FIXED[mode];
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}

type Cols = { [K in keyof Look]: Look[K] extends string ? THREE.Color : Look[K] extends number ? number : THREE.Vector3 };
const COLOR_KEYS = ["top", "mid", "low", "glow", "light", "hemiSky", "hemiGround", "cloud", "cloudGlow", "bird"] as const;
const NUM_KEYS = ["disc", "lightI", "hemiI", "cloudGlowI", "night"] as const;

function toCols(l: Look): Cols {
  const c = {} as Record<string, unknown>;
  for (const k of COLOR_KEYS) c[k] = new THREE.Color(l[k]);
  for (const k of NUM_KEYS) c[k] = l[k];
  c.glowDir = new THREE.Vector3(...l.glowDir).normalize();
  return c as Cols;
}
const KEY_COLS = KEYS.map(([h, l]) => [h, toCols(l)] as const);
const RAIN_COLS = Object.fromEntries(Object.entries(RAIN).map(([k, v]) => [k, new THREE.Color(v as string)])) as Record<string, THREE.Color>;

function sample(hour: number, rain: number, out: Cols) {
  let i = 0;
  while (i < KEY_COLS.length - 2 && KEY_COLS[i + 1][0] <= hour) i++;
  const [h0, a] = KEY_COLS[i];
  const [h1, b] = KEY_COLS[i + 1];
  const t = THREE.MathUtils.smootherstep(hour, h0, h1);
  for (const k of COLOR_KEYS) {
    out[k].copy(a[k]).lerp(b[k], t);
    if (RAIN_COLS[k] && rain > 0) out[k].lerp(RAIN_COLS[k], rain * 0.62 * (1 - out.night * 0.7));
  }
  for (const k of NUM_KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  out.glowDir.copy(a.glowDir).lerp(b.glowDir, t).normalize();
  out.lightI *= 1 - rain * 0.4;
  out.disc *= 1 - rain;
}

export function DayCycle({ mode, rain, sun, hemi }: { mode: TimeMode; rain: number; sun: React.RefObject<THREE.DirectionalLight | null>; hemi: React.RefObject<THREE.HemisphereLight | null> }) {
  const { scene } = useThree();
  const cur = useMemo(() => toCols(DAWN), []);
  const want = useMemo(() => toCols(DAWN), []);
  const first = useRef(true);
  const tick = useRef(0);
  useFrame((_, dt) => {
    // rain fades in and out over a few seconds
    atmo.rain += (rain - atmo.rain) * Math.min(1, dt * 0.4);
    if (Math.abs(rain - atmo.rain) < 0.002) atmo.rain = rain;
    const hour = hourFor(mode);
    atmo.hour = hour;
    sample(hour, atmo.rain, want);
    const k = first.current ? 1 : Math.min(1, dt * 1.2);
    first.current = false;
    for (const key of COLOR_KEYS) cur[key].lerp(want[key], k);
    for (const key of NUM_KEYS) cur[key] += (want[key] - cur[key]) * k;
    cur.glowDir.lerp(want.glowDir, k).normalize();
    atmo.night = cur.night;

    const u = skyMat.uniforms;
    (u.top.value as THREE.Color).copy(cur.top);
    (u.mid.value as THREE.Color).copy(cur.mid);
    (u.low.value as THREE.Color).copy(cur.low);
    (u.sunCol.value as THREE.Color).copy(cur.glow);
    (u.sunDir.value as THREE.Vector3).copy(cur.glowDir);
    u.disc.value = cur.disc;
    if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(cur.low);
    seaMat.color.copy(cur.cloud);
    seaMat.emissive.copy(cur.cloudGlow);
    seaMat.emissiveIntensity = cur.cloudGlowI;
    driftMat.color.copy(cur.cloud);
    driftMat.emissive.copy(cur.cloudGlow);
    seaFloorMat.color.copy(cur.cloudGlow).lerp(cur.low, 0.6);
    birdMat.color.copy(cur.bird);
    birdMat.opacity = 1 - cur.night;
    if (sun.current) {
      sun.current.color.copy(cur.light);
      sun.current.intensity = cur.lightI;
    }
    if (hemi.current) {
      hemi.current.color.copy(cur.hemiSky);
      hemi.current.groundColor.copy(cur.hemiGround);
      hemi.current.intensity = cur.hemiI;
    }
    // windows: a warm glow by day, properly lit by night
    windowMat.emissiveIntensity = 0.9 + cur.night * 2.4;
    tick.current += dt;
    if (tick.current > 1) {
      tick.current = 0;
      sound.setAtmosphere(cur.night, atmo.rain);
    }
  });
  return null;
}

/* ---------- stars ---------- */

export function Stars() {
  const pts = useMemo(() => {
    const r = rng(404);
    const n = 1100;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const y = 0.04 + Math.pow(r(), 0.7) * 0.96;
      const rad = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * rad * 380, y * 380, Math.sin(a) * rad * 380], i * 3);
      const c = new THREE.Color().setHSL(0.6 + r() * 0.12, 0.5, 0.75 + r() * 0.25);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  const mat = useMemo(() => new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false }), []);
  const ref = useRef<THREE.Points>(null);
  useFrame(({ camera, clock }) => {
    const o = Math.max(0, atmo.night - 0.35) / 0.65;
    mat.opacity = o * (1 - atmo.rain) * (0.82 + Math.sin(clock.elapsedTime * 2.3) * 0.08);
    if (ref.current) {
      ref.current.visible = mat.opacity > 0.01;
      ref.current.position.copy(camera.position);
      ref.current.rotation.y = clock.elapsedTime * 0.004;
    }
  });
  return <points ref={ref} geometry={pts} material={mat} renderOrder={-9} frustumCulled={false} />;
}

/* ---------- a soft round glow, shared by lamps, fireflies and fireworks ---------- */

let glowTex: THREE.Texture | null = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.25, "rgba(255,255,255,0.7)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/* ---------- fireflies ---------- */

export function Fireflies({ spots, reduce }: { spots: [number, number, number][]; reduce: boolean }) {
  const n = 90;
  const seeds = useMemo(() => {
    const r = rng(77);
    return Array.from({ length: n }, () => {
      const s = spots[Math.floor(r() * spots.length)] ?? [0, 0, 0];
      return { x: s[0] + (r() - 0.5) * 4.4, y: s[1] + 0.3 + r() * 1.4, z: s[2] + (r() - 0.5) * 4.4, p: r() * 10, sp: 0.4 + r() * 0.6 };
    });
  }, [spots]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    return g;
  }, []);
  const mat = useMemo(
    () => new THREE.PointsMaterial({ size: 0.22, map: glowTexture(), color: "#E8FF9A", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    [],
  );
  const ref = useRef<THREE.Points>(null);
  useFrame(({ clock }) => {
    const o = Math.max(0, atmo.night - 0.4) / 0.6 * (1 - atmo.rain * 0.8);
    mat.opacity = o;
    if (ref.current) ref.current.visible = o > 0.01;
    if (o < 0.01) return;
    const t = reduce ? 0 : clock.elapsedTime;
    const arr = geo.attributes.position.array as Float32Array;
    seeds.forEach((f, i) => {
      arr[i * 3] = f.x + Math.sin(t * f.sp + f.p) * 0.6;
      arr[i * 3 + 1] = f.y + Math.sin(t * f.sp * 1.7 + f.p * 2) * 0.25;
      arr[i * 3 + 2] = f.z + Math.cos(t * f.sp * 0.8 + f.p) * 0.6;
    });
    geo.attributes.position.needsUpdate = true;
    mat.size = 0.16 + Math.sin(t * 3) * 0.03;
  });
  return <points ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

/* ---------- plaza lamps light up after dusk ---------- */

export const LAMPS: [number, number][] = [
  [3.2, 0.2],
  [0.2, 3.2],
  [-3.2, -0.2],
  [-0.2, -3.2],
];

export function LampGlow() {
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  const mat = useMemo(() => new THREE.SpriteMaterial({ map: glowTexture(), color: "#FFC76B", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }), []);
  useFrame(({ clock }) => {
    const n = THREE.MathUtils.smoothstep(atmo.night, 0.25, 0.8);
    mat.opacity = n * (0.85 + Math.sin(clock.elapsedTime * 7) * 0.03);
    lights.current.forEach((l) => l && (l.intensity = n * 3.2));
    sprites.current.forEach((s) => s && (s.visible = n > 0.01));
  });
  return (
    <group position={[PLAZA_CENTER[0], 0, PLAZA_CENTER[1]]}>
      {LAMPS.map(([x, z], i) => (
        <group key={i} position={[x, 1.42, z]}>
          <sprite ref={(el) => void (sprites.current[i] = el)} material={mat} scale={1.3} />
          <pointLight ref={(el) => void (lights.current[i] = el)} color="#FFB85C" intensity={0} distance={5.5} decay={1.6} />
        </group>
      ))}
    </group>
  );
}

/* ---------- rain ---------- */

export function Rain({ center }: { center: React.RefObject<THREE.Vector3> }) {
  const n = 1400;
  const box = 44;
  const geo = useMemo(() => {
    const r = rng(5);
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * box,
        y = r() * 26 - 6,
        z = (r() - 0.5) * box;
      pos.set([x, y, z, x + 0.05, y - 0.55, z + 0.03], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  const mat = useMemo(() => new THREE.LineBasicMaterial({ color: "#E8ECFF", transparent: true, opacity: 0, depthWrite: false }), []);
  const ref = useRef<THREE.LineSegments>(null);
  const fall = useRef(0);
  useFrame((_, dt) => {
    mat.opacity = atmo.rain * 0.42;
    const g = ref.current;
    if (!g) return;
    g.visible = atmo.rain > 0.01;
    if (!g.visible) return;
    fall.current = (fall.current + dt * 15) % 26;
    const c = center.current;
    g.position.set(c.x, c.y - fall.current + 13, c.z);
  });
  return (
    <group>
      <lineSegments ref={ref} geometry={geo} material={mat} frustumCulled={false} />
      <RainTwin geo={geo} mat={mat} center={center} fall={fall} />
    </group>
  );
}

/** a second copy stacked above, so the falling column is seamless */
function RainTwin({ geo, mat, center, fall }: { geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial; center: React.RefObject<THREE.Vector3>; fall: React.RefObject<number> }) {
  const ref = useRef<THREE.LineSegments>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    g.visible = atmo.rain > 0.01;
    const c = center.current;
    g.position.set(c.x + 7, c.y - fall.current + 13 + 26, c.z - 5);
  });
  return <lineSegments ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

