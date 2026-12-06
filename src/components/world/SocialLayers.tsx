"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html, QuadraticBezierLine } from "@react-three/drei";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { CELL, HALF, PLAZA_CENTER, towerHeight } from "./layout";
import { atmo } from "./fx";
import { glowTexture } from "./Atmosphere";

/**
 * The social layer of the map: meetup flags, poll boards, crews' coloured arcs, the island of the
 * week's crown, night-market stalls after dusk, the owner's mood in the sky, and today's footprints.
 */

export type SocialLayer = {
  stalls: Record<string, { offer: string; url: string | null; until: string }>;
  moods: Record<string, "focus" | "open" | "away">;
  polls: { roomId: string; question: string }[];
  meetups: { id: string; roomId: string; title: string; at: string; minutes: number; going: number }[];
  crews: { color: string; rooms: string[] }[];
  star: { roomId: string; visitors: number } | null;
};

const top = (r: PublicRoom) => towerHeight(r.net);
const cx = (r: PublicRoom) => r.gx * CELL;
const cz = (r: PublicRoom) => r.gy * CELL;
const pointer = {
  onPointerOver: (e: ThreeEvent<PointerEvent>) => (e.stopPropagation(), (document.body.style.cursor = "pointer")),
  onPointerOut: () => (document.body.style.cursor = ""),
};
const tap = (fn: () => void) => (e: ThreeEvent<MouseEvent>) => {
  if (e.delta > 8) return;
  e.stopPropagation();
  fn();
};

export const meetupLive = (m: { at: string; minutes: number }, now = Date.now()) => now >= Date.parse(m.at) && now < Date.parse(m.at) + m.minutes * 60_000;

/* ---------- meetup flags ---------- */

const pole = new THREE.MeshStandardMaterial({ color: "#6E5A86", roughness: 0.8 });

function MeetupFlag({ room, meetup, label, onOpen }: { room: PublicRoom; meetup: SocialLayer["meetups"][number]; label: boolean; onOpen: () => void }) {
  const cloth = useRef<THREE.Mesh>(null);
  const live = meetupLive(meetup);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: live ? "#FF7A59" : "#7FD1B9", emissive: live ? "#FF5A36" : "#2E8F78", emissiveIntensity: live ? 0.7 : 0.25, side: THREE.DoubleSide, roughness: 0.7 }), [live]);
  useFrame(({ clock }) => {
    if (cloth.current) cloth.current.rotation.y = Math.sin(clock.elapsedTime * (live ? 5 : 2.5)) * 0.3;
  });
  const x = cx(room) + HALF - 0.45;
  const z = cz(room) + HALF - 0.45;
  const when = new Date(meetup.at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  return (
    <group position={[x, top(room), z]} onClick={tap(onOpen)} {...pointer}>
      <mesh material={pole} position-y={0.75} castShadow>
        <cylinderGeometry args={[0.025, 0.03, 1.5, 8]} />
      </mesh>
      <mesh ref={cloth} material={mat} position={[0, 1.3, 0]}>
        <planeGeometry args={[0.5, 0.3]} />
      </mesh>
      {live && (
        <sprite position-y={1.3} scale={1.4}>
          <spriteMaterial map={glowTexture()} color="#FF9A6B" transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.6} />
        </sprite>
      )}
      {(label || live) && (
        <Html position={[0, 1.85, 0]} center zIndexRange={[12, 0]}>
          <button className={`meet-tag${live ? " live" : ""}`} onClick={onOpen}>
            {live ? `Meetup on now: ${meetup.title}` : `Meetup ${when}: ${meetup.title}`}
            {meetup.going > 0 && <span> · {meetup.going} going</span>}
          </button>
        </Html>
      )}
    </group>
  );
}

/* ---------- poll boards ---------- */

const wood = new THREE.MeshStandardMaterial({ color: "#8A5A3C", roughness: 1 });
const boardFace = new THREE.MeshStandardMaterial({ color: "#F4EAD2", roughness: 0.9 });

function PollBoard({ room, question, label, onOpen }: { room: PublicRoom; question: string; label: boolean; onOpen: () => void }) {
  const x = cx(room) + HALF - 0.3;
  const z = cz(room);
  return (
    <group position={[x, top(room), z]} rotation-y={-Math.PI / 2} onClick={tap(onOpen)} {...pointer}>
      {[-0.18, 0.18].map((dx) => (
        <mesh key={dx} material={wood} position={[dx, 0.32, 0]}>
          <boxGeometry args={[0.04, 0.64, 0.04]} />
        </mesh>
      ))}
      <mesh material={boardFace} position-y={0.62} castShadow>
        <boxGeometry args={[0.52, 0.34, 0.04]} />
      </mesh>
      <Html position={[0, 1.05, 0]} center zIndexRange={[12, 0]}>
        <button className={`poll-tag${label ? " on" : ""}`} onClick={onOpen}>
          {label ? `Poll: ${question}` : "Poll"}
        </button>
      </Html>
    </group>
  );
}

/* ---------- crews: a coloured arc through their islands ---------- */

function CrewArcs({ rooms, crews }: { rooms: PublicRoom[]; crews: SocialLayer["crews"] }) {
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  return (
    <>
      {crews.flatMap((c, ci) =>
        c.rooms.slice(1).map((id, i) => {
          const A = byId.get(c.rooms[i]);
          const B = byId.get(id);
          if (!A || !B) return null;
          const s = new THREE.Vector3(cx(A), top(A) + 0.9, cz(A));
          const e = new THREE.Vector3(cx(B), top(B) + 0.9, cz(B));
          const mid = s.clone().lerp(e, 0.5);
          mid.y += 1.4 + s.distanceTo(e) * 0.12;
          return <QuadraticBezierLine key={`${ci}-${i}`} start={s} end={e} mid={mid} color={c.color} lineWidth={2.4} transparent opacity={0.85} />;
        }),
      )}
    </>
  );
}

/* ---------- island of the week ---------- */

const crownMat = new THREE.MeshStandardMaterial({ color: "#FFD45E", emissive: "#E09A12", emissiveIntensity: 0.5, metalness: 0.7, roughness: 0.3 });

function Crown({ room }: { room: PublicRoom }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current) return;
    g.current.rotation.y = clock.elapsedTime * 0.6;
    g.current.position.y = top(room) + 4.3 + Math.sin(clock.elapsedTime * 1.4) * 0.1;
  });
  return (
    <group ref={g} position={[cx(room), top(room) + 4.3, cz(room)]}>
      <mesh material={crownMat}>
        <cylinderGeometry args={[0.42, 0.36, 0.22, 20, 1, true]} />
      </mesh>
      {Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2;
        return (
          <mesh key={i} material={crownMat} position={[Math.cos(a) * 0.4, 0.22, Math.sin(a) * 0.4]}>
            <coneGeometry args={[0.08, 0.24, 6]} />
          </mesh>
        );
      })}
      <sprite scale={2}>
        <spriteMaterial map={glowTexture()} color="#FFD45E" transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.5} />
      </sprite>
    </group>
  );
}

function Spotlight({ room, visitors, onGo }: { room: PublicRoom; visitors: number; onGo: (id: string) => void }) {
  const x = PLAZA_CENTER[0] - 2.4;
  const z = PLAZA_CENTER[1] - 2.4;
  return (
    <group position={[x, 0, z]} onClick={tap(() => onGo(room.id))} {...pointer}>
      {[-0.32, 0.32].map((dx) => (
        <mesh key={dx} material={wood} position={[dx, 0.5, 0]}>
          <boxGeometry args={[0.06, 1, 0.06]} />
        </mesh>
      ))}
      <mesh material={boardFace} position-y={0.95} castShadow>
        <boxGeometry args={[0.86, 0.5, 0.05]} />
      </mesh>
      <mesh material={crownMat} position-y={1.32}>
        <coneGeometry args={[0.12, 0.2, 5]} />
      </mesh>
      <Html position={[0, 1.75, 0]} center zIndexRange={[12, 0]}>
        <button className="star-tag" onClick={() => onGo(room.id)}>
          <b>Island of the week</b> {room.profile.name}, {visitors} visitors
        </button>
      </Html>
    </group>
  );
}

/* ---------- the night market: a stall that opens after dusk ---------- */

const awning = new THREE.MeshStandardMaterial({ color: "#F7A6B8", roughness: 0.8, side: THREE.DoubleSide });
const lamp = new THREE.MeshStandardMaterial({ color: "#FFE3A0", emissive: "#FFB347", emissiveIntensity: 1.5 });

function Stall({ room, offer, label, onOpen }: { room: PublicRoom; offer: string; label: boolean; onOpen: () => void }) {
  const g = useRef<THREE.Group>(null);
  const [open, setOpen] = useState(atmo.night > 0.45);
  useFrame(() => {
    const o = atmo.night > 0.45;
    if (o !== open) setOpen(o);
    if (g.current) g.current.scale.setScalar(THREE.MathUtils.lerp(g.current.scale.x, o ? 1 : 0.001, 0.08));
  });
  return (
    <group ref={g} position={[cx(room) - HALF + 0.35, top(room), cz(room)]} rotation-y={Math.PI / 2} scale={0.001} onClick={tap(onOpen)} {...pointer}>
      <mesh material={wood} position={[0, 0.25, 0]} castShadow>
        <boxGeometry args={[0.6, 0.5, 0.3]} />
      </mesh>
      {[-0.28, 0.28].map((dx) => (
        <mesh key={dx} material={wood} position={[dx, 0.6, 0.12]}>
          <boxGeometry args={[0.03, 0.7, 0.03]} />
        </mesh>
      ))}
      <mesh material={awning} position={[0, 0.98, 0.05]} rotation-x={-0.35}>
        <planeGeometry args={[0.72, 0.36]} />
      </mesh>
      <mesh material={lamp} position={[0, 0.8, 0.18]}>
        <sphereGeometry args={[0.05, 10, 8]} />
      </mesh>
      {open && (
        <Html position={[0, 1.35, 0]} center zIndexRange={[12, 0]}>
          <button className={`stall-tag${label ? " on" : ""}`} onClick={onOpen}>
            {label ? `Tonight's offer: ${offer}` : "Night market"}
          </button>
        </Html>
      )}
    </group>
  );
}

/* ---------- the owner's mood, in the sky over their island ---------- */

const sunMat = new THREE.MeshBasicMaterial({ color: "#FFD27A" });
const cloudMat = new THREE.MeshStandardMaterial({ color: "#B8A6F0", emissive: "#6C58B8", emissiveIntensity: 0.25, roughness: 1, transparent: true, opacity: 0.92 });
const moonMat = new THREE.MeshBasicMaterial({ color: "#E8ECFF" });

const MOOD_TEXT = { focus: "Heads down, building", open: "Open to chat", away: "Away for now" } as const;

function MoodSky({ room, mood, label }: { room: PublicRoom; mood: "focus" | "open" | "away"; label: boolean }) {
  const g = useRef<THREE.Group>(null);
  const seed = room.id.charCodeAt(1) || 0;
  useFrame(({ clock }) => {
    if (!g.current) return;
    const t = clock.elapsedTime + seed;
    g.current.position.y = top(room) + 5.4 + Math.sin(t * 0.7) * 0.15;
    if (mood === "open") g.current.rotation.z = t * 0.3;
  });
  return (
    <group position={[cx(room) - 0.9, 0, cz(room) - 0.9]}>
      <group ref={g} position-y={top(room) + 5.4}>
        {mood === "open" && (
          <>
            <mesh material={sunMat}>
              <sphereGeometry args={[0.3, 16, 12]} />
            </mesh>
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i / 8) * Math.PI * 2;
              return (
                <mesh key={i} material={sunMat} position={[Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0]} rotation-z={a - Math.PI / 2}>
                  <coneGeometry args={[0.05, 0.16, 4]} />
                </mesh>
              );
            })}
            <sprite scale={2.2}>
              <spriteMaterial map={glowTexture()} color="#FFD27A" transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.6} />
            </sprite>
          </>
        )}
        {mood === "focus" &&
          [
            [0, 0, 0, 0.42],
            [0.42, -0.08, 0, 0.32],
            [-0.4, -0.1, 0.05, 0.3],
            [0.1, 0.22, -0.05, 0.3],
          ].map(([x, y, z, r], i) => (
            <mesh key={i} material={cloudMat} position={[x, y, z]}>
              <sphereGeometry args={[r, 14, 10]} />
            </mesh>
          ))}
        {mood === "away" && (
          <group rotation-z={0.5}>
            <mesh material={moonMat}>
              <torusGeometry args={[0.26, 0.09, 8, 20, Math.PI * 1.25]} />
            </mesh>
            <sprite scale={1.6}>
              <spriteMaterial map={glowTexture()} color="#C9D2FF" transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.45} />
            </sprite>
          </group>
        )}
        {label && (
          <Html position={[0, 0.85, 0]} center zIndexRange={[12, 0]} style={{ pointerEvents: "none" }}>
            <div className={`mood-tag ${mood}`}>
              {room.profile.owner?.split(" ")[0] ?? "The owner"}: {MOOD_TEXT[mood].toLowerCase()}
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

/* ---------- ghost footprints: where people walked today ---------- */

const footGeo = new THREE.CircleGeometry(0.11, 10);
footGeo.rotateX(-Math.PI / 2);

export function GhostTrail({ heightAt, reduce }: { heightAt: (x: number, z: number) => number | null; reduce: boolean }) {
  const [steps, setSteps] = useState<[number, number, number][]>([]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false, vertexColors: false }), []);
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch("/api/social?ghosts=1")
        .then((r) => r.json())
        .then((j) => !stop && Array.isArray(j.steps) && setSteps(j.steps))
        .catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    steps.forEach(([x, z, hue], i) => {
      const y = heightAt(x, z);
      o.position.set(x, (y ?? 0) + 0.03, z);
      // a left and right foot, side by side
      o.position.x += i % 2 ? 0.09 : -0.09;
      o.scale.set(0.8, 1, 1.3);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, col.setHSL(hue / 255, 0.55, 0.78));
    });
    m.count = steps.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [steps, heightAt]);
  useFrame(({ clock }) => {
    // faint by day, glowing softly at night
    mat.opacity = 0.14 + atmo.night * 0.5 + (reduce ? 0 : Math.sin(clock.elapsedTime * 0.8) * 0.04 * atmo.night);
  });
  return <instancedMesh ref={mesh} args={[footGeo, mat, 1500]} frustumCulled={false} renderOrder={1} />;
}

/* ---------- all of it ---------- */

export function SocialLayers({
  rooms,
  social,
  focusId,
  hoverId,
  onOpen,
  onGo,
}: {
  rooms: PublicRoom[];
  social: SocialLayer;
  focusId: string | null;
  hoverId: string | null;
  onOpen: (roomId: string) => void;
  onGo: (roomId: string) => void;
}) {
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const lit = focusId ?? hoverId;
  // the next meetup per island
  const flags = useMemo(() => {
    const m = new Map<string, SocialLayer["meetups"][number]>();
    for (const x of social.meetups) if (!m.has(x.roomId)) m.set(x.roomId, x);
    return m;
  }, [social.meetups]);
  const star = social.star ? byId.get(social.star.roomId) : null;
  return (
    <>
      {[...flags].map(([id, m]) => {
        const r = byId.get(id);
        return r ? <MeetupFlag key={id} room={r} meetup={m} label={lit === id} onOpen={() => onOpen(id)} /> : null;
      })}
      {social.polls.map((p) => {
        const r = byId.get(p.roomId);
        return r ? <PollBoard key={p.roomId} room={r} question={p.question} label={lit === p.roomId} onOpen={() => onOpen(p.roomId)} /> : null;
      })}
      {Object.entries(social.stalls).map(([id, s]) => {
        const r = byId.get(id);
        return r ? <Stall key={id} room={r} offer={s.offer} label={lit === id} onOpen={() => onOpen(id)} /> : null;
      })}
      {Object.entries(social.moods).map(([id, m]) => {
        const r = byId.get(id);
        return r ? <MoodSky key={id} room={r} mood={m} label={lit === id} /> : null;
      })}
      <CrewArcs rooms={rooms} crews={social.crews} />
      {star && (
        <>
          <Crown room={star} />
          <Spotlight room={star} visitors={social.star!.visitors} onGo={onGo} />
        </>
      )}
    </>
  );
}
