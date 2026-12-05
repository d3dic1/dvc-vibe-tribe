"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { sound } from "./audio";

/**
 * A bird made of lantern light. Ask for something you need and it lifts off from you, flies over the
 * bridges to the islands that match, circles each one, and leaves a glowing lantern hanging above it.
 * It visits the weakest match first and saves the best for last, then stays circling there.
 */

export type LanternTarget = { id: string; name: string; rank: number; pos: THREE.Vector3 };

const SPEED = 11;
const CIRCLE = 1.5;

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,240,200,1)");
  grd.addColorStop(0.25, "rgba(255,200,110,0.7)");
  grd.addColorStop(1, "rgba(255,170,80,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function pillarTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, "rgba(255,210,130,0)");
  grd.addColorStop(1, "rgba(255,210,130,1)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

type Leg = { from: THREE.Vector3; to: THREE.Vector3; dur: number; target: number };

export function LanternBird({ targets, start, reduce, onVisit }: { targets: LanternTarget[]; start: THREE.Vector3; reduce: boolean; onVisit?: (id: string) => void }) {
  const bird = useRef<THREE.Group>(null);
  const wingL = useRef<THREE.Group>(null);
  const wingR = useRef<THREE.Group>(null);
  const [reached, setReached] = useState<Set<number>>(() => new Set());
  const trail = useRef<(THREE.Sprite | null)[]>([]);
  const mats = useMemo(() => {
    const glow = glowTexture();
    return {
      body: new THREE.MeshBasicMaterial({ color: "#FFE2A8", toneMapped: false, fog: false }),
      wing: new THREE.MeshBasicMaterial({ color: "#FFD27A", transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false, fog: false }),
      glow: new THREE.SpriteMaterial({ map: glow, color: "#FFC46B", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
      // a solid bright heart, so it still reads against the pale sky from the whole-map view
      core: new THREE.SpriteMaterial({ map: glow, color: "#FFFFFF", transparent: true, depthWrite: false, toneMapped: false, fog: false }),
      spark: new THREE.SpriteMaterial({ map: glow, color: "#FFD99A", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
      pillar: new THREE.MeshBasicMaterial({ map: pillarTexture(), color: "#FFC46B", transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false }),
      paper: new THREE.MeshBasicMaterial({ color: "#FFCF7A", toneMapped: false }),
    };
  }, []);

  // weakest first, best last; each leg arcs over the gap between islands
  const legs = useMemo(() => {
    const order = [...targets].sort((a, b) => b.rank - a.rank);
    const out: Leg[] = [];
    let at = start.clone().add(new THREE.Vector3(0, 1.6, 0));
    for (const t of order) {
      const to = t.pos.clone().add(new THREE.Vector3(0, 2.6, 0));
      out.push({ from: at, to, dur: Math.max(1.1, at.distanceTo(to) / SPEED), target: targets.indexOf(t) });
      at = to;
    }
    return out;
  }, [targets, start]);

  const st = useRef({ t: 0, leg: 0, circling: false, trail: [] as { p: THREE.Vector3; t: number }[], lastSpark: 0 });
  useEffect(() => {
    st.current = { t: 0, leg: 0, circling: false, trail: [], lastSpark: 0 };
    if (reduce) setReached(new Set(targets.map((_, i) => i)));
    else {
      setReached(new Set());
      sound.play("chime", 0.35);
    }
  }, [legs, reduce, targets]);

  const tmp = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Vector3() }), []);
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const b = bird.current;
    if (!b || !legs.length) return;
    const s = st.current;
    const time = clock.elapsedTime;
    const last = legs[legs.length - 1];
    let flapping = 1;
    if (reduce) {
      s.leg = legs.length;
    } else if (s.leg < legs.length) {
      s.t += dt;
      const L = legs[s.leg];
      if (!s.circling) {
        const u = Math.min(1, s.t / L.dur);
        const e = u * u * (3 - 2 * u);
        tmp.p.lerpVectors(L.from, L.to, e);
        tmp.p.y += Math.sin(Math.PI * u) * Math.min(6, L.from.distanceTo(L.to) * 0.25);
        if (u >= 1) {
          s.circling = true;
          s.t = 0;
          setReached((r) => new Set(r).add(L.target));
          sound.play("pluck", 0.45);
          onVisit?.(targets[L.target].id);
        }
      } else {
        const a = (s.t / CIRCLE) * Math.PI * 2;
        tmp.p.copy(L.to).add(tmp.q.set(Math.sin(a) * 1.4, Math.sin(a * 2) * 0.15, Math.cos(a) * 1.4 - 1.4));
        if (s.t >= CIRCLE) {
          s.circling = false;
          s.t = 0;
          s.leg++;
        }
      }
    }
    if (s.leg >= legs.length) {
      // settle into a slow loop over the best match
      const a = time * 0.9;
      tmp.p.copy(last.to).add(tmp.q.set(Math.sin(a) * 1.3, 0.3 + Math.sin(a * 2) * 0.12, Math.cos(a) * 1.3));
      flapping = 0.6;
    }
    // face the way it is going
    const dx = tmp.p.x - b.position.x,
      dz = tmp.p.z - b.position.z;
    if (dx * dx + dz * dz > 1e-6) {
      let diff = Math.atan2(dx, dz) - b.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      b.rotation.y += diff * Math.min(1, dt * 10);
    }
    b.position.copy(tmp.p);
    const flap = Math.sin(time * 14) * 0.7 * flapping;
    if (wingL.current) wingL.current.rotation.z = flap;
    if (wingR.current) wingR.current.rotation.z = -flap;

    // a trail of embers that fade behind it
    if (!reduce && time - s.lastSpark > 0.05) {
      s.lastSpark = time;
      s.trail.unshift({ p: b.position.clone(), t: time });
      s.trail.length = Math.min(s.trail.length, trail.current.length);
    }
    trail.current.forEach((sp, i) => {
      if (!sp) return;
      const e = s.trail[i];
      sp.visible = Boolean(e);
      if (!e) return;
      const age = (time - e.t) / 0.9;
      sp.position.copy(e.p);
      sp.position.y -= age * 0.3;
      sp.scale.setScalar(Math.max(0, 1.4 * (1 - age)));
    });
  });

  return (
    <>
      <group ref={bird} position={start.clone().add(new THREE.Vector3(0, 1.6, 0))}>
        <sprite material={mats.glow} scale={4.2} />
        <sprite material={mats.core} scale={0.9} />
        <mesh material={mats.body} scale={[0.14, 0.12, 0.3]}>
          <sphereGeometry args={[1, 12, 8]} />
        </mesh>
        <mesh material={mats.body} position={[0, 0.05, 0.25]} scale={0.1}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
        {/* a long streaming tail */}
        <mesh material={mats.wing} position={[0, 0, -0.42]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.16, 0.4]} />
        </mesh>
        <group ref={wingL} position={[0.08, 0.04, 0]}>
          <mesh material={mats.wing} position={[0.3, 0, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[0.6, 0.26]} />
          </mesh>
        </group>
        <group ref={wingR} position={[-0.08, 0.04, 0]}>
          <mesh material={mats.wing} position={[-0.3, 0, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[0.6, 0.26]} />
          </mesh>
        </group>
      </group>
      {Array.from({ length: 16 }, (_, i) => (
        <sprite key={i} ref={(el) => void (trail.current[i] = el)} material={mats.spark} visible={false} />
      ))}
      {targets.map((t, i) =>
        reached.has(i) ? (
          <group key={t.id} position={[t.pos.x, t.pos.y, t.pos.z]}>
            {/* a column of warm light, and a paper lantern hanging in it */}
            <mesh material={mats.pillar} position-y={4.5}>
              <cylinderGeometry args={[0.55, 0.55, 9, 16, 1, true]} />
            </mesh>
            <mesh material={mats.paper} position-y={3.6} scale={[0.32, 0.4, 0.32]}>
              <sphereGeometry args={[1, 12, 10]} />
            </mesh>
            <sprite material={mats.glow} position-y={3.6} scale={1.8} />
            <Html position={[0, 4.4, 0]} center zIndexRange={[30, 0]} style={{ pointerEvents: "none" }}>
              <div className="lantern-tag">
                <b>{t.rank}</b>
                {t.name}
              </div>
            </Html>
          </group>
        ) : null,
      )}
    </>
  );
}
