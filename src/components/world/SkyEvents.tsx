"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { atmo, fx } from "./fx";

/**
 * Rare things in the sky, so a second visit can show something the first did not:
 * a rainbow rising out of the cloud sea when rain clears, an aurora flowing round the horizon at
 * night, and a shooting star every so often on a clear night.
 */

/* ---------- rainbow ---------- */

const rainbowFrag = /* glsl */ `
uniform float fade;
varying vec2 vUv;
vec3 band(float t) {
  // red on the outside, violet inside, soft at both edges
  vec3 c = vec3(0.0);
  c += vec3(1.0, 0.35, 0.4) * smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.18, 0.32, t));
  c += vec3(1.0, 0.72, 0.3) * smoothstep(0.16, 0.3, t) * (1.0 - smoothstep(0.3, 0.44, t));
  c += vec3(0.98, 0.95, 0.45) * smoothstep(0.28, 0.42, t) * (1.0 - smoothstep(0.42, 0.56, t));
  c += vec3(0.5, 0.92, 0.55) * smoothstep(0.4, 0.54, t) * (1.0 - smoothstep(0.54, 0.68, t));
  c += vec3(0.45, 0.7, 1.0) * smoothstep(0.52, 0.66, t) * (1.0 - smoothstep(0.66, 0.8, t));
  c += vec3(0.7, 0.5, 1.0) * smoothstep(0.64, 0.78, t) * (1.0 - smoothstep(0.85, 1.0, t));
  return c;
}
void main() {
  // vUv.x runs along the arc, vUv.y across it (0 outer .. 1 inner)
  float ends = smoothstep(0.0, 0.18, vUv.x) * smoothstep(0.0, 0.18, 1.0 - vUv.x);
  vec3 c = band(vUv.y);
  float a = max(c.r, max(c.g, c.b));
  // painted over the sky rather than added to it, so the bands keep their colour against a pale sky
  gl_FragColor = vec4(c / max(a, 0.001), a * 0.42 * fade * ends);
}`;

const arcVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function arcGeometry(r: number, w: number, seg = 96) {
  // a half ring standing upright, uv.x along it, uv.y from outer to inner edge
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI;
    for (const [k, rad] of [
      [0, r],
      [1, r - w],
    ] as const) {
      pos.push(Math.cos(a) * rad, Math.sin(a) * rad, 0);
      uv.push(i / seg, k);
    }
    if (i < seg) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const RAINBOW_FOR = 55;

function Rainbow({ center }: { center: [number, number] }) {
  const ref = useRef<THREE.Mesh>(null);
  const st = useRef({ t: -1, armed: false });
  const geo = useMemo(() => arcGeometry(48, 5.5), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: arcVert,
        fragmentShader: rainbowFrag,
        uniforms: { fade: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const start = useRef<(cam: THREE.Camera) => void>(() => {});
  start.current = (cam) => {
    const m = ref.current;
    if (!m) return;
    // stand it far out in front of the viewer, rising out of the clouds and facing them
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    m.position.set(center[0] + fwd.x * 48, -18, center[1] + fwd.z * 48);
    m.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0);
    st.current.t = 0;
  };
  const pending = useRef(false);
  useEffect(() => fx.on((e) => void (e.type === "rainbow" && (pending.current = true))), []);

  useFrame(({ camera }, dt) => {
    const s = st.current;
    // rain that was really coming down has just cleared, in daylight
    if (atmo.rain > 0.45) s.armed = true;
    if (s.armed && atmo.rain < 0.15) {
      s.armed = false;
      if (atmo.night < 0.5 && s.t < 0) pending.current = true;
    }
    if (pending.current) {
      pending.current = false;
      start.current(camera);
    }
    const m = ref.current;
    if (!m) return;
    if (s.t < 0) {
      m.visible = false;
      return;
    }
    s.t += dt;
    const k = Math.min(1, s.t / 6) * Math.min(1, Math.max(0, (RAINBOW_FOR - s.t) / 10)) * (1 - atmo.night);
    mat.uniforms.fade.value = k;
    m.visible = k > 0.001;
    if (s.t > RAINBOW_FOR) s.t = -1;
  });
  return <mesh ref={ref} geometry={geo} material={mat} visible={false} renderOrder={-1} />;
}

/* ---------- aurora ---------- */

const auroraVert = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const auroraFrag = /* glsl */ `
uniform float time;
uniform float strength;
uniform vec2 center;
uniform vec2 camFwd;
varying vec2 vUv;
varying vec3 vWorld;
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
void main() {
  float a = vUv.x * 40.0;
  // folds of the curtain drift sideways and ripple
  float fold = noise(a * 0.7 + time * 0.08) * 0.6 + noise(a * 2.3 - time * 0.15) * 0.4;
  float bright = smoothstep(0.35, 0.85, fold);
  // rays: fine vertical streaks
  float rays = 0.6 + 0.4 * noise(a * 11.0 + time * 0.3);
  float base = 0.12 + 0.5 * noise(a * 0.9 + 3.0);
  float y = vUv.y;
  float shape = smoothstep(base - 0.05, base + 0.08, y) * (1.0 - smoothstep(base + 0.15, 1.0, y));
  vec3 col = mix(vec3(0.35, 1.0, 0.7), vec3(0.75, 0.45, 1.0), smoothstep(base + 0.1, 0.95, y));
  // only part of the horizon is lit at any time, and it wanders
  float lit = smoothstep(0.35, 0.8, noise(vUv.x * 6.0 + time * 0.02));
  // only the curtain beyond the islands, as seen from the camera, so it never hangs in front of them
  float beyond = smoothstep(0.15, 0.65, dot(normalize(vWorld.xz - center), camFwd));
  gl_FragColor = vec4(col * bright * rays * shape * lit * beyond * strength, 1.0);
}`;

function Aurora({ center }: { center: [number, number] }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: auroraVert,
        fragmentShader: auroraFrag,
        uniforms: { time: { value: 0 }, strength: { value: 0 }, center: { value: new THREE.Vector2(center[0], center[1]) }, camFwd: { value: new THREE.Vector2(0, -1) } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const ref = useRef<THREE.Mesh>(null);
  const fwd = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock, camera }) => {
    const k = THREE.MathUtils.smoothstep(atmo.night, 0.55, 0.95) * (1 - atmo.rain);
    camera.getWorldDirection(fwd);
    (mat.uniforms.camFwd.value as THREE.Vector2).set(fwd.x, fwd.z).normalize();
    mat.uniforms.strength.value = k * 0.8;
    mat.uniforms.time.value = clock.elapsedTime;
    if (ref.current) ref.current.visible = k > 0.01;
  });
  return (
    <mesh ref={ref} material={mat} position={[center[0], 26, center[1]]} visible={false} renderOrder={-1}>
      <cylinderGeometry args={[110, 110, 64, 96, 1, true]} />
    </mesh>
  );
}

/* ---------- shooting stars ---------- */

function ShootingStars({ center }: { center: [number, number] }) {
  const ref = useRef<THREE.Mesh>(null);
  const st = useRef({ next: 6, t: -1, from: new THREE.Vector3(), dir: new THREE.Vector3() });
  const mat = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 8;
    const g = c.getContext("2d")!;
    const grd = g.createLinearGradient(0, 0, 128, 0);
    grd.addColorStop(0, "rgba(255,255,255,0)");
    grd.addColorStop(0.85, "rgba(220,230,255,0.8)");
    grd.addColorStop(1, "rgba(255,255,255,1)");
    g.fillStyle = grd;
    g.fillRect(0, 2, 128, 4);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  }, []);
  const fire = useRef(false);
  useEffect(() => fx.on((e) => void (e.type === "shooting-star" && (fire.current = true))), []);
  useFrame(({ clock, camera }, dt) => {
    const s = st.current;
    const m = ref.current;
    if (!m) return;
    const now = clock.elapsedTime;
    const clear = atmo.night > 0.7 && atmo.rain < 0.2;
    if ((clear && now > s.next && s.t < 0) || fire.current) {
      fire.current = false;
      s.next = now + 7 + Math.random() * 14;
      // just beyond the islands as the viewer sees them, dropping towards the cloud sea:
      // the map camera always looks down, so a star high overhead would never be seen
      const fwd = new THREE.Vector3();
      camera.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
      const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const off = (Math.random() - 0.5) * 70;
      const ahead = 38 + Math.random() * 22;
      s.from.set(center[0] + fwd.x * ahead + side.x * off, 16 + Math.random() * 12, center[1] + fwd.z * ahead + side.z * off);
      s.dir.copy(side).multiplyScalar(Math.random() < 0.5 ? 1 : -1).add(new THREE.Vector3(0, -0.6, 0)).normalize();
      s.t = 0;
    }
    if (s.t < 0) {
      m.visible = false;
      return;
    }
    s.t += dt;
    const life = s.t / 1.1;
    if (life >= 1) {
      s.t = -1;
      m.visible = false;
      return;
    }
    m.visible = true;
    m.position.copy(s.from).addScaledVector(s.dir, s.t * 38);
    // face the camera, then turn so the bright head leads along its path on screen
    m.lookAt(camera.position);
    const sc = Math.sin(Math.PI * life);
    m.scale.set(16 * sc + 2, 0.9, 1);
    mat.opacity = sc;
    const p0 = m.position.clone().project(camera);
    const p1 = m.position.clone().add(s.dir).project(camera);
    m.rotateZ(Math.atan2(p1.y - p0.y, (p1.x - p0.x) * (camera as THREE.PerspectiveCamera).aspect));
  });
  return (
    <mesh ref={ref} material={mat} visible={false}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

export function SkyEvents({ center }: { center: [number, number] }) {
  return (
    <>
      <Rainbow center={center} />
      <Aurora center={center} />
      <ShootingStars center={center} />
    </>
  );
}
