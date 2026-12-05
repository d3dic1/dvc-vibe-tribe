"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html, QuadraticBezierLine } from "@react-three/drei";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import type { BridgeView } from "@/lib/alive";
import type { JarState } from "../CommunityJar";
import { countdown } from "../IslandLife";
import { CELL, HALF, PLAZA_CENTER, towerHeight } from "./layout";
import { atmo } from "./fx";
import { glowTexture } from "./Atmosphere";
import { Balloon } from "./Moments";

/**
 * The living layer of the map: owners' lanterns, matchmaker bridges, the community jar and what
 * it unlocks, launch countdowns, swap-day signposts, paper birds carrying quotes and the seasons.
 */

export type Life = { owners: string[]; bridges: BridgeView[]; jar: JarState | null; swap: Map<string, string> };

const top = (r: PublicRoom) => towerHeight(r.net);

/* ---------- owners' lanterns: lit while the owner is online ---------- */

const paper = new THREE.MeshStandardMaterial({ color: "#FFD58A", emissive: "#FFB347", emissiveIntensity: 1.4, roughness: 0.6 });
const cap = new THREE.MeshStandardMaterial({ color: "#5E4C7A", roughness: 0.8 });

function Lantern({ room }: { room: PublicRoom }) {
  const g = useRef<THREE.Group>(null);
  const seed = room.id.charCodeAt(room.id.length - 1);
  useFrame(({ clock }) => {
    if (!g.current) return;
    const t = clock.elapsedTime + seed;
    g.current.position.y = top(room) + 3.1 + Math.sin(t * 1.3) * 0.12;
    g.current.rotation.y = t * 0.4;
  });
  return (
    <group ref={g} position={[room.gx * CELL - HALF + 0.7, top(room) + 3.1, room.gy * CELL - HALF + 0.7]}>
      <mesh material={paper}>
        <cylinderGeometry args={[0.2, 0.24, 0.42, 12]} />
      </mesh>
      <mesh material={cap} position-y={0.24}>
        <cylinderGeometry args={[0.12, 0.2, 0.06, 12]} />
      </mesh>
      <sprite scale={1.6}>
        <spriteMaterial map={glowTexture()} color="#FFC46B" transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.75} />
      </sprite>
    </group>
  );
}

export function OwnerLanterns({ rooms, owners }: { rooms: PublicRoom[]; owners: string[] }) {
  const on = rooms.filter((r) => owners.includes(r.id));
  return (
    <>
      {on.map((r) => (
        <Lantern key={r.id} room={r} />
      ))}
    </>
  );
}

/* ---------- matchmaker bridges ---------- */

export function MatchBridges({ rooms, bridges, focusId, hoverId }: { rooms: PublicRoom[]; bridges: BridgeView[]; focusId: string | null; hoverId: string | null }) {
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const lit = focusId ?? hoverId;
  const shown = bridges.filter((b) => b.confirmed || (lit && (b.a === lit || b.b === lit)));
  return (
    <>
      {shown.map((b) => {
        const A = byId.get(b.a);
        const B = byId.get(b.b);
        if (!A || !B) return null;
        const s = new THREE.Vector3(A.gx * CELL, top(A) + 1.6, A.gy * CELL);
        const e = new THREE.Vector3(B.gx * CELL, top(B) + 1.6, B.gy * CELL);
        const mid = s.clone().lerp(e, 0.5);
        mid.y += 2.5 + s.distanceTo(e) * 0.22;
        const label = lit && (b.a === lit || b.b === lit);
        return (
          <group key={`${b.a}|${b.b}`}>
            <QuadraticBezierLine
              start={s}
              end={e}
              mid={mid}
              color={b.confirmed ? "#FFC86B" : "#FFF3E2"}
              lineWidth={b.confirmed ? 3 : 1.6}
              dashed={!b.confirmed}
              dashScale={4}
              dashSize={0.6}
              gapSize={0.5}
              transparent
              opacity={b.confirmed ? 0.95 : 0.7}
            />
            {label && (
              <Html position={[mid.x, mid.y - 0.9, mid.z]} center zIndexRange={[12, 0]} style={{ pointerEvents: "none" }}>
                <div className={`bridge-tag${b.confirmed ? " built" : ""}`}>
                  {b.confirmed ? `Bridge built: ${A.profile.name} and ${B.profile.name}` : `Could meet: ${b.reason}`}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </>
  );
}

/* ---------- the community jar at Tribe Center ---------- */

const glass = new THREE.MeshPhysicalMaterial({ color: "#DDF3FF", transparent: true, opacity: 0.32, roughness: 0.05, transmission: 0.6, thickness: 0.1 });
const gold = new THREE.MeshStandardMaterial({ color: "#FFCF4A", emissive: "#C98A10", emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.35 });
const cork = new THREE.MeshStandardMaterial({ color: "#B98A5E", roughness: 1 });

export function CommunityJar({ jar, onOpen }: { jar: JarState | null; onOpen: () => void }) {
  const [hover, setHover] = useState(false);
  const fill = useRef<THREE.Mesh>(null);
  const goal = jar?.next?.at ?? jar?.goals.at(-1)?.at ?? 100;
  // what's in the jar counts towards the next goal, past the last one it stays full
  const prev = jar ? [...jar.goals].reverse().find((g) => g.done)?.at ?? 0 : 0;
  const frac = jar ? (jar.next ? Math.max(0.04, (jar.total - prev) / (goal - prev)) : 1) : 0.04;
  useFrame((_, dt) => {
    if (!fill.current) return;
    const s = THREE.MathUtils.damp(fill.current.scale.y, frac, 3, dt);
    fill.current.scale.y = s;
    fill.current.position.y = 0.12 + s * 0.45;
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return;
    e.stopPropagation();
    onOpen();
  };
  return (
    <group
      position={[PLAZA_CENTER[0] + 2.4, 0, PLAZA_CENTER[1] - 2.4]}
      onClick={click}
      onPointerOver={(e) => (e.stopPropagation(), setHover(true), (document.body.style.cursor = "pointer"))}
      onPointerOut={() => (setHover(false), (document.body.style.cursor = ""))}
    >
      <mesh material={cork} position-y={0.06} castShadow receiveShadow>
        <cylinderGeometry args={[0.55, 0.6, 0.12, 20]} />
      </mesh>
      <mesh ref={fill} material={gold} position-y={0.3}>
        <cylinderGeometry args={[0.38, 0.38, 0.9, 20]} />
      </mesh>
      <mesh material={glass} position-y={0.62}>
        <cylinderGeometry args={[0.44, 0.44, 1.05, 24, 1, true]} />
      </mesh>
      <mesh material={cork} position-y={1.2}>
        <cylinderGeometry args={[0.3, 0.34, 0.14, 16]} />
      </mesh>
      <Html position={[0, 1.75, 0]} center zIndexRange={[12, 0]} style={{ pointerEvents: "none" }}>
        <div className={`jar-tag${hover ? " on" : ""}`}>
          <b>Community jar</b>
          {jar ? (jar.next ? ` ${jar.total} of ${jar.next.at}` : ` ${jar.total}, all goals reached`) : ""}
        </div>
      </Html>
    </group>
  );
}

/* ---------- unlocked by the jar: sky lanterns at dusk, hot air balloons ---------- */

export function SkyLanterns({ center, radius, reduce }: { center: [number, number]; radius: number; reduce: boolean }) {
  const N = 40;
  const pts = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    return g;
  }, []);
  const mat = useMemo(() => new THREE.PointsMaterial({ size: 0.9, map: glowTexture(), color: "#FFB45C", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => ({ a: (i * 2.399) % (Math.PI * 2), r: Math.sqrt((i + 0.5) / N) * radius, off: (i * 0.618) % 1 })), [radius]);
  useFrame(({ clock }) => {
    mat.opacity = Math.min(1, atmo.night * 1.6);
    if (mat.opacity < 0.01) return;
    const arr = pts.attributes.position.array as Float32Array;
    const t = clock.elapsedTime * (reduce ? 0.2 : 1);
    seeds.forEach((s, i) => {
      const k = (s.off + t * 0.012) % 1;
      arr[i * 3] = center[0] + Math.cos(s.a + k * 0.6) * s.r;
      arr[i * 3 + 1] = 2 + k * 26;
      arr[i * 3 + 2] = center[1] + Math.sin(s.a + k * 0.6) * s.r;
    });
    pts.attributes.position.needsUpdate = true;
  });
  return <points geometry={pts} material={mat} frustumCulled={false} />;
}

function DriftBalloon({ center, radius, phase, height }: { center: [number, number]; radius: number; phase: number; height: number }) {
  const g = useRef<THREE.Group>(null);
  const scale = useRef(1.4);
  useFrame(({ clock }) => {
    if (!g.current) return;
    const t = clock.elapsedTime * 0.025 + phase;
    g.current.position.set(center[0] + Math.cos(t) * radius, height + Math.sin(t * 3) * 0.8, center[1] + Math.sin(t) * radius);
  });
  return (
    <group ref={g}>
      <Balloon scale={scale} />
    </group>
  );
}

export function JarBalloons({ center, radius }: { center: [number, number]; radius: number }) {
  return (
    <>
      <DriftBalloon center={center} radius={radius * 0.8} phase={0} height={11} />
      <DriftBalloon center={center} radius={radius * 1.05} phase={2.1} height={14} />
      <DriftBalloon center={center} radius={radius * 0.6} phase={4.2} height={9} />
    </>
  );
}

/* ---------- launch countdowns: a pill and a rocket waiting on the pad ---------- */

const rocketBody = new THREE.MeshStandardMaterial({ color: "#FFF3E2", roughness: 0.5 });
const rocketFin = new THREE.MeshStandardMaterial({ color: "#E8604C", roughness: 0.6 });

function Countdown({ room }: { room: PublicRoom }) {
  const [label, setLabel] = useState(() => countdown(room.launch!.at));
  const rocket = useRef<THREE.Group>(null);
  useEffect(() => {
    const t = setInterval(() => setLabel(countdown(room.launch!.at)), 1000);
    return () => clearInterval(t);
  }, [room.launch]);
  const gone = Date.parse(room.launch!.at) <= Date.now();
  useFrame(({ clock }, dt) => {
    if (!rocket.current) return;
    if (gone) {
      rocket.current.position.y += dt * 9;
      rocket.current.visible = rocket.current.position.y < 40;
    } else rocket.current.rotation.z = Math.sin(clock.elapsedTime * 9) * (Date.parse(room.launch!.at) - Date.now() < 60_000 ? 0.04 : 0);
  });
  if (gone && Date.now() - Date.parse(room.launch!.at) > 10 * 60_000) return null;
  const x = room.gx * CELL + HALF - 0.6;
  const z = room.gy * CELL - HALF + 0.6;
  return (
    <>
      <group ref={rocket} position={[x, top(room) + 0.05, z]}>
        <mesh material={rocketBody} position-y={0.35}>
          <cylinderGeometry args={[0.12, 0.14, 0.5, 12]} />
        </mesh>
        <mesh material={rocketFin} position-y={0.7}>
          <coneGeometry args={[0.12, 0.22, 12]} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} material={rocketFin} position={[Math.cos((i * Math.PI * 2) / 3) * 0.15, 0.15, Math.sin((i * Math.PI * 2) / 3) * 0.15]} rotation-y={(-i * Math.PI * 2) / 3}>
            <boxGeometry args={[0.12, 0.18, 0.03]} />
          </mesh>
        ))}
      </group>
      {!gone && (
        <Html position={[x, top(room) + 1.35, z]} center zIndexRange={[12, 0]} style={{ pointerEvents: "none" }}>
          <div className="launch-pill">Launch in {label}</div>
        </Html>
      )}
    </>
  );
}

export function LaunchCountdowns({ rooms }: { rooms: PublicRoom[] }) {
  return (
    <>
      {rooms
        .filter((r) => r.launch)
        .map((r) => (
          <Countdown key={r.id} room={r} />
        ))}
    </>
  );
}

/* ---------- swap day: a signpost pointing at today's partner ---------- */

const post = new THREE.MeshStandardMaterial({ color: "#8A5A3C", roughness: 1 });
const board = new THREE.MeshStandardMaterial({ color: "#FFE2A8", roughness: 0.9 });

export function SwapSign({ room, partner, onGo }: { room: PublicRoom; partner: PublicRoom; onGo: (id: string) => void }) {
  const x = room.gx * CELL - HALF + 0.45;
  const z = room.gy * CELL + HALF - 0.45;
  const angle = Math.atan2(partner.gy * CELL - z, partner.gx * CELL - x);
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return;
    e.stopPropagation();
    onGo(partner.id);
  };
  return (
    <group position={[x, top(room), z]} onClick={click} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={() => (document.body.style.cursor = "")}>
      <mesh material={post} position-y={0.45} castShadow>
        <cylinderGeometry args={[0.04, 0.05, 0.9, 8]} />
      </mesh>
      <group position-y={0.78} rotation-y={-angle}>
        <mesh material={board} position-x={0.22} castShadow>
          <boxGeometry args={[0.5, 0.16, 0.04]} />
        </mesh>
        <mesh material={board} position-x={0.5} rotation-z={-Math.PI / 2}>
          <coneGeometry args={[0.1, 0.1, 3]} />
        </mesh>
      </group>
      <Html position={[0, 1.25, 0]} center zIndexRange={[12, 0]}>
        <button className="swap-tag" onClick={() => onGo(partner.id)}>
          Swap day: visit {partner.profile.name}
        </button>
      </Html>
    </group>
  );
}

/* ---------- paper birds carrying what customers and visitors said ---------- */

const birdMat = new THREE.MeshStandardMaterial({ color: "#FFFDF6", roughness: 0.8, side: THREE.DoubleSide });
const birdGeo = (() => {
  const g = new THREE.BufferGeometry();
  // a folded paper bird: body ridge and two wings
  const v = [0, 0, 0.22, 0, 0.02, -0.18, 0.2, 0.06, -0.02, 0, 0, 0.22, 0, 0.02, -0.18, -0.2, 0.06, -0.02];
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
})();

type Quote = { text: string; who: string };

function PaperBird({ room, i, n, quote, open, onTap }: { room: PublicRoom; i: number; n: number; quote: Quote; open: boolean; onTap: () => void }) {
  const g = useRef<THREE.Group>(null);
  const hover = useRef(false);
  const clock = useRef(0);
  const cx = room.gx * CELL;
  const cz = room.gy * CELL;
  useFrame(({ clock: c }, dt) => {
    if (!g.current) return;
    // it hangs in the air while you point at it or read it
    clock.current += dt * (open || hover.current ? 0.02 : 0.14);
    const t = clock.current + (i / n) * Math.PI * 2;
    const r = 1.5 + i * 0.3;
    g.current.position.set(cx + Math.cos(t) * r, top(room) + 2.7 + Math.sin(t * 2 + i) * 0.2, cz + Math.sin(t) * r);
    g.current.rotation.y = -t;
    g.current.rotation.z = Math.sin(c.elapsedTime * 6 + i) * 0.25;
  });
  return (
    <group ref={g}>
      <mesh geometry={birdGeo} material={birdMat} scale={2.6} />
      <mesh
        visible={false}
        onClick={(e) => (e.stopPropagation(), onTap())}
        onPointerOver={(e) => (e.stopPropagation(), (hover.current = true), (document.body.style.cursor = "pointer"))}
        onPointerOut={() => ((hover.current = false), (document.body.style.cursor = ""))}
      >
        <sphereGeometry args={[0.55, 8, 6]} />
      </mesh>
      {open && (
        <Html center position={[0, 0.7, 0]} zIndexRange={[20, 0]}>
          <figure className="bird-quote" onClick={onTap}>
            <blockquote>{quote.text}</blockquote>
            <figcaption>{quote.who}</figcaption>
          </figure>
        </Html>
      )}
    </group>
  );
}

export function QuoteBirds({ room }: { room: PublicRoom }) {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    setOpen(null);
    const t = room.profile.testimonials ?? [];
    if (t.length) return setQuotes(t.map((x) => ({ text: x.quote, who: x.who })));
    // no testimonials yet: the latest guestbook notes fly instead
    let stop = false;
    fetch(`/api/guestbook?room=${encodeURIComponent(room.id)}`)
      .then((r) => r.json())
      .then((j) => !stop && setQuotes((j.entries ?? []).slice(0, 3).map((e: { text: string; name: string }) => ({ text: e.text, who: `${e.name}, in the guestbook` }))))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [room]);
  return (
    <>
      {quotes.map((q, i) => (
        <PaperBird key={i} room={room} i={i} n={quotes.length} quote={q} open={open === i} onTap={() => setOpen((o) => (o === i ? null : i))} />
      ))}
    </>
  );
}

/* ---------- the seasons, by the real month ---------- */

export type Season = "winter" | "spring" | "summer" | "autumn";
export function seasonNow(): Season {
  const forced = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("season") : null;
  if (forced === "winter" || forced === "spring" || forced === "summer" || forced === "autumn") return forced;
  const m = new Date().getMonth();
  return m === 11 || m <= 1 ? "winter" : m <= 4 ? "spring" : m <= 7 ? "summer" : "autumn";
}

const SEASON_LOOK: Record<Season, { colors: string[]; size: number; fall: number; sway: number; n: number }> = {
  winter: { colors: ["#FFFFFF", "#EAF4FF"], size: 0.38, fall: 1.1, sway: 0.5, n: 520 },
  spring: { colors: ["#FFC2D1", "#F7A6B8", "#FFFFFF"], size: 0.2, fall: 0.7, sway: 1.1, n: 300 },
  summer: { colors: ["#FFF6C9", "#FFFFFF"], size: 0.14, fall: 0.25, sway: 0.8, n: 220 },
  autumn: { colors: ["#F2994A", "#E8604C", "#F2C94C", "#C0703A"], size: 0.24, fall: 0.9, sway: 1.3, n: 300 },
};

export function Seasons({ center, radius, reduce }: { center: [number, number]; radius: number; reduce: boolean }) {
  const season = useMemo(seasonNow, []);
  const look = SEASON_LOOK[season];
  const n = reduce ? Math.floor(look.n / 3) : look.n;
  const H = 22;
  const { geo, seeds } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const s: { x: number; z: number; y: number; ph: number; sp: number }[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      s.push({ x: center[0] + Math.cos(a) * r, z: center[1] + Math.sin(a) * r, y: Math.random() * H, ph: Math.random() * 10, sp: 0.6 + Math.random() * 0.8 });
      const c = new THREE.Color(look.colors[i % look.colors.length]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return { geo: g, seeds: s };
  }, [n, radius, center, look]);
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: look.size,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        map: season === "summer" || season === "winter" ? glowTexture() : null,
        blending: season === "summer" ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    [look, season],
  );
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const arr = geo.attributes.position.array as Float32Array;
    seeds.forEach((s, i) => {
      s.y -= dt * look.fall * s.sp * (season === "summer" ? Math.sin(t * 0.3 + s.ph) : 1);
      if (s.y < -2) s.y = H;
      if (s.y > H + 1) s.y = 0;
      arr[i * 3] = s.x + Math.sin(t * 0.5 * s.sp + s.ph) * look.sway;
      arr[i * 3 + 1] = s.y;
      arr[i * 3 + 2] = s.z + Math.cos(t * 0.4 * s.sp + s.ph) * look.sway;
    });
    geo.attributes.position.needsUpdate = true;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}
