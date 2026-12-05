"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { atmo, fx } from "./fx";
import { rng } from "./layout";
import { sound } from "./audio";
import { whaleShade } from "./SeaShadow";

/**
 * A whale made of cloud. Every few minutes it rises out of the cloud sea at the edge of the
 * archipelago, blows a spout, sings, and sinks back. Rare enough that seeing it feels lucky.
 */

const FIRST = 24; // seconds after the world loads
const EVERY = 160;
const DUR = 38;
const SWEEP = 1.5; // radians of the ring covered in one pass

const puff = new THREE.IcosahedronGeometry(1, 2);
// no fog: it swims far out, and should read as a shape against the sea, not dissolve into it
const whaleMat = new THREE.MeshLambertMaterial({ color: "#F6F1FF", emissive: "#EADFFF", emissiveIntensity: 0.5, fog: false });
const spoutMat = new THREE.MeshLambertMaterial({ color: "#FFFFFF", emissive: "#FFEFF6", emissiveIntensity: 0.7, fog: false });
const eyeMat = new THREE.MeshBasicMaterial({ color: "#3B2E5C" });
const DAY_EMIT = new THREE.Color("#EADFFF");
const NIGHT_EMIT = new THREE.Color("#8FB0FF");

// body profile from head (0) to tail stock
const RADII = [1.35, 2.0, 2.35, 2.45, 2.3, 1.95, 1.5, 1.05, 0.7, 0.45];
const SEG = 1.45;

type Props = {
  center: [number, number];
  radius: number;
  reduce: boolean;
  /** called once per pass, as it breaks the surface */
  onSurface?: (pos: THREE.Vector3) => void;
};

export function Whale({ center, radius, reduce, onSurface }: Props) {
  const root = useRef<THREE.Group>(null);
  const segs = useRef<(THREE.Group | null)[]>([]);
  const tail = useRef<THREE.Group>(null);
  const spout = useRef<(THREE.Mesh | null)[]>([]);
  const st = useRef({ clock: 0, next: FIRST, pass: null as null | { t: number; a0: number; dir: number; surfaced: boolean; sung: boolean }, spout: [] as { t: number; v: THREE.Vector3 }[] });
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Vector3(), head: new THREE.Vector3() }), []);
  const surfaceRef = useRef(onSurface);
  surfaceRef.current = onSurface;

  // lumpy cloud puffs per segment, fixed so it never shimmers
  const body = useMemo(() => {
    const r = rng(42);
    return RADII.map((rad, i) => ({
      z: -i * SEG,
      rad,
      puffs: Array.from({ length: i < 8 ? 3 : 2 }, (_, k) => ({
        x: (r() - 0.5) * rad * 0.5,
        y: (k === 0 ? 0 : r() * 0.5) * rad * 0.5,
        z: (r() - 0.5) * SEG * 0.6,
        s: rad * (k === 0 ? 1 : 0.55 + r() * 0.3),
      })),
    }));
  }, []);

  useEffect(() => fx.on((e) => {
    if (e.type === "whale" && !st.current.pass) st.current.next = st.current.clock;
  }), []);

  function start(cam: THREE.Vector3) {
    const s = st.current;
    // swim across the far side of the islands, as seen from wherever the camera is now
    const mid = Math.atan2(center[1] - cam.z, center[0] - cam.x);
    const dir = Math.random() < 0.5 ? 1 : -1;
    s.pass = { t: 0, a0: mid - dir * SWEEP * 0.5, dir, surfaced: false, sung: false };
    s.next = s.clock + EVERY + Math.random() * 40;
  }

  const pathAt = (u: number, out: THREE.Vector3) => {
    const p = st.current.pass!;
    const a = p.a0 + p.dir * SWEEP * u;
    const rr = radius * (1 - 0.05 * Math.sin(Math.PI * u));
    // rise, cruise along the surface with a gentle roll of the swell, then sink
    const sm = (x: number) => x * x * (3 - 2 * x);
    const rise = sm(Math.min(1, u / 0.2)) * sm(Math.min(1, (1 - u) / 0.2));
    return out.set(center[0] + Math.cos(a) * rr, -28 + 20 * rise + Math.sin(u * Math.PI * 5) * 0.8 * rise, center[1] + Math.sin(a) * rr);
  };

  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1);
    const s = st.current;
    s.clock += dt;
    const g = root.current;
    if (!g) return;
    whaleMat.emissive.copy(DAY_EMIT).lerp(NIGHT_EMIT, atmo.night);
    whaleMat.emissiveIntensity = 0.5 + atmo.night * 0.45;

    if (!s.pass && s.clock >= s.next) start(camera.position);
    const p = s.pass;
    g.visible = Boolean(p) || s.spout.length > 0;
    if (p) {
      p.t += dt;
      const u = p.t / DUR;
      if (u >= 1) {
        s.pass = null;
        whaleShade.k = 0;
      } else {
        pathAt(u, tmp.p);
        pathAt(Math.min(1, u + 0.01), tmp.q);
        g.position.copy(tmp.p);
        g.lookAt(tmp.q);
        // its dark shape shows through the clouds as it comes up, and fades as it dives
        whaleShade.x = tmp.p.x;
        whaleShade.z = tmp.p.z;
        whaleShade.dx = tmp.q.x - tmp.p.x;
        whaleShade.dz = tmp.q.z - tmp.p.z;
        whaleShade.k = 0.42 * THREE.MathUtils.smoothstep(tmp.p.y, -27, -19);
        // swim: a wave runs down the body to the flukes
        const t = s.clock;
        segs.current.forEach((sg, i) => {
          if (sg) sg.position.y = Math.sin(t * 1.5 - i * 0.55) * 0.18 * (i / RADII.length) * (reduce ? 0.3 : 1);
        });
        if (tail.current) tail.current.rotation.x = Math.sin(t * 1.5 - RADII.length * 0.55) * 0.35 * (reduce ? 0.3 : 1);

        const camDist = camera.position.distanceTo(g.position);
        const vol = THREE.MathUtils.clamp(1.2 - camDist / 170, 0, 1);
        if (!p.surfaced && u > 0.16) {
          p.surfaced = true;
          surfaceRef.current?.(g.position.clone());
        }
        if (!p.sung && u > 0.24) {
          p.sung = true;
          sound.whale(vol);
          // the spout, from the blowhole on top of the head
          tmp.head.set(0, RADII[1] * 0.85, SEG * 4 - SEG * 0.6);
          g.localToWorld(tmp.head);
          s.spout = Array.from({ length: spout.current.length }, (_, k) => ({
            t: -k * 0.06,
            v: new THREE.Vector3((Math.random() - 0.5) * 2, 7 + Math.random() * 4, (Math.random() - 0.5) * 2),
          }));
          spout.current.forEach((m) => m && m.position.copy(tmp.head));
        }
      }
    }
    // spout puffs rise, spread and shrink away
    if (s.spout.length) {
      let alive = 0;
      s.spout.forEach((sp, k) => {
        const m = spout.current[k];
        sp.t += dt;
        if (!m) return;
        if (sp.t < 0) return void (m.visible = false);
        const life = sp.t / 2.2;
        if (life >= 1) return void (m.visible = false);
        alive++;
        m.visible = true;
        m.position.addScaledVector(sp.v, dt);
        sp.v.y -= 2.6 * dt;
        sp.v.x *= 1 - dt * 0.4;
        sp.v.z *= 1 - dt * 0.4;
        m.scale.setScalar((Math.sin(Math.PI * Math.min(1, life * 1.3)) * 0.9 + 0.1) * 1.5);
      });
      if (!alive && s.spout.every((sp) => sp.t > 0)) s.spout = [];
    }
  });

  return (
    <>
      <group ref={root} visible={false} scale={1.6}>
        {/* head at +z (lookAt faces +z), tail down -z; shifted so the middle of the body is the origin */}
        <group position-z={SEG * 4}>
          {body.map((b, i) => (
            <group key={i} ref={(el) => void (segs.current[i] = el)} position-z={b.z}>
              {b.puffs.map((pf, k) => (
                <mesh key={k} geometry={puff} material={whaleMat} position={[pf.x, pf.y, pf.z]} scale={[pf.s * 0.95, pf.s * 0.78, pf.s * 0.85]} />
              ))}
              {i === 2 && (
                <>
                  {/* pectoral fins */}
                  <mesh geometry={puff} material={whaleMat} position={[2.3, -0.9, 0.2]} rotation={[0.3, 0.4, -0.5]} scale={[1.6, 0.28, 0.75]} />
                  <mesh geometry={puff} material={whaleMat} position={[-2.3, -0.9, 0.2]} rotation={[0.3, -0.4, 0.5]} scale={[1.6, 0.28, 0.75]} />
                </>
              )}
              {i === 1 && (
                <>
                  <mesh geometry={puff} material={eyeMat} position={[1.55, 0.1, 0.55]} scale={0.16} />
                  <mesh geometry={puff} material={eyeMat} position={[-1.55, 0.1, 0.55]} scale={0.16} />
                </>
              )}
            </group>
          ))}
          <group ref={tail} position-z={-(RADII.length * SEG - 0.2)}>
            <mesh geometry={puff} material={whaleMat} position={[1.2, 0, -0.7]} rotation={[0, 0.5, 0]} scale={[1.7, 0.24, 0.8]} />
            <mesh geometry={puff} material={whaleMat} position={[-1.2, 0, -0.7]} rotation={[0, -0.5, 0]} scale={[1.7, 0.24, 0.8]} />
          </group>
        </group>
      </group>
      {Array.from({ length: 12 }, (_, k) => (
        <mesh key={k} ref={(el) => void (spout.current[k] = el)} geometry={puff} material={spoutMat} visible={false} />
      ))}
    </>
  );
}
