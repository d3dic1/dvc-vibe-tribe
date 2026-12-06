"use client";
import { Suspense, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, PerformanceMonitor, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { PublicRoom } from "@/lib/rooms";
import { PROP_CATALOG } from "@/lib/spec";
import { CELL, HALF, MAINFRAME, PLAZA_CENTER, Walkable, safeAvatar, clearEntrances, entrancesFor, mainframeStand, roomPoint, rng, towerHeight, type Obstacle } from "./layout";
import { Sky, CloudSea, DriftingClouds, Birds, SUN_DIR, FOG } from "./Sky";
import { RoomIsland, BOARD, type Doors, type Fall } from "./Island";
import type { FallSide } from "./Waterfall";
import { Plaza, Bridges, OpenPlots } from "./Plaza";
import { Avatar, type Anim } from "./Avatar";
import { sound } from "./audio";
import { DECOR, PROP_MODELS, avatarUrl } from "./models";
import { buildShots, sampleShot, type Shot, type Caption } from "./cinematic";
import { EffectComposer, Bloom, Vignette, Noise, ToneMapping, DepthOfField, N8AO, TiltShift2 } from "@react-three/postprocessing";
import { ToneMappingMode, type DepthOfFieldEffect } from "postprocessing";
import { Paint } from "./Paint";
import { DayCycle, Stars, Fireflies, LampGlow, Rain } from "./Atmosphere";
import { Balloon, Moments, mailboxPoint } from "./Moments";
import { LanternBird, type LanternTarget } from "./LanternBird";
import { Parcel, QuestParcels, type WorldQuest } from "./Courier";
import { IslandWeathers } from "./IslandWeather";
import { Constellations } from "./Constellations";
import { GuideBird } from "./GuideBird";
import type { IslandWeather } from "@/lib/weather";
import { Airship, airshipAt, airshipScale, makeArrival, riderAt, LEAVE, type Arrival } from "./Blimp";
import { Whale } from "./Whale";
import { AgentBots, type AgentWork } from "./AgentBots";
import { landing, type LandingStop } from "./landing";
import { SeaShadows } from "./SeaShadow";
import { SunRays } from "./SunRays";
import { SkyEvents } from "./SkyEvents";
import { fx, EMOTES, EMOTE_ANIM, type Emote, type TimeMode } from "./fx";
import { spotsFor, meet, type Spot, type Activity } from "./villagerLife";
import { GhostTrail, SocialLayers, type SocialLayer } from "./SocialLayers";
import { CommunityJar, JarBalloons, LaunchCountdowns, MatchBridges, OwnerLanterns, QuoteBirds, Seasons, SkyLanterns, SwapSign, type Life as LiveLayer } from "./Alive";
import { AMB_KINDS, type AmbKind } from "./audio";

export type Other = { id: string; x: number; z: number; avatar: string; name: string | null };

export type SceneApi = {
  focusRoom: (id: string, opts?: { instant?: boolean; walk?: boolean }) => void;
  overview: (instant?: boolean) => void;
  zoom: (factor: number) => void;
  rotate: (delta: number) => void;
  follow: () => void;
  snapshot: (type?: string) => string | null;
  player: () => { x: number; z: number };
  emote: (e: Emote) => void;
};

type Props = {
  rooms: PublicRoom[];
  avatar: string;
  playerName: string | null;
  hoverId: string | null;
  focusId: string | null;
  nearId: string | null;
  newIds: Set<string>;
  others: Other[];
  /** tap another visitor's name to see their tribe and trade cards */
  onVisitor?: (id: string) => void;
  npcCount: number;
  reduce: boolean;
  /** islands building themselves in: bump a room's number to build its latest version (an owner's draft, a live approval) */
  builds?: Record<string, number>;
  /** islands just approved, rising out of the cloud sea */
  rising?: Record<string, boolean>;
  /** the real weather where owners are */
  weather?: Record<string, IslandWeather>;
  /** routes people have walked between islands, drawn as constellations at night */
  trails?: { a: string; b: string; count: number }[];
  /** open courier quests, and the one the visitor is carrying */
  quests?: WorldQuest[];
  carrying?: string | null;
  onQuest?: (roomId: string) => void;
  /** Wick, the field guide, flying beside the visitor */
  guideBird?: boolean;
  /** a lantern bird flying to these islands, best match first; a new n sends a new bird */
  lantern?: { ids: string[]; n: number } | null;
  frozen: boolean;
  start: { roomId: string | null };
  apiRef: React.Ref<SceneApi>;
  onHover: (id: string | null) => void;
  onEnterRoom: (id: string | null) => void;
  onSelectRoom: (id: string) => void;
  onOpenProfile: (id: string) => void;
  onNear: (id: string | null) => void;
  onPlot: () => void;
  onMode: (m: CamMode) => void;
  onReady: () => void;
  /** first-person camera at the character's eyes */
  firstPerson: boolean;
  onExitFirstPerson: () => void;
  /** bump to play the onboarding film; set to 0 to stop it */
  cinemaKey: number;
  onCinemaShot: (i: number, total: number, dur: number, caption: Caption) => void;
  onCinemaEnd: () => void;
  /** sky: which time of day to show, and how much rain (0..1) */
  timeMode: TimeMode;
  rain: number;
  onEmote: (e: Emote) => void;
  /** room id -> open right now, for rooms with opening hours */
  open: Record<string, boolean>;
  /** owners' AI agents at work right now, by room */
  agents?: Record<string, AgentWork>;
  /** the landing page's route: the airship flies it as the page scrolls (see landing.ts) */
  landingStops?: LandingStop[] | null;
  /** the living layer: owners online, matchmaker bridges, the jar, swap day */
  life?: LiveLayer;
  onJar?: () => void;
  onSwap?: (roomId: string) => void;
  /** meetups, polls, stalls, moods, crews and the island of the week */
  social?: SocialLayer | null;
  /** short ids of the visitor's friends: their name tags glow gold */
  friends?: string[];
  onSocialOpen?: (roomId: string) => void;
};

export type CamMode = "follow" | "room" | "free" | "overview";

const PITCH = 0.66;
const FOV = 30;
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/* ------------------------------------------------------------------ */

const propFoot = (k: string) => PROP_CATALOG[k as keyof typeof PROP_CATALOG]?.footprint ?? ([0.5, 0.5] as [number, number]);

/** a bridge lands on the north (v = 0) or west (u = 0) edge, where back walls stand */
function doorsFor(w: Walkable, r: PublicRoom): Doors {
  return { n: Boolean(w.get(r.gx, r.gy - 1)), w: Boolean(w.get(r.gx - 1, r.gy)) };
}

/** about a third of the islands have a spring pouring off an open front edge, never under a bridge */
function fallFor(w: Walkable, r: PublicRoom): Fall | null {
  const rr = rng(r.id + "fall");
  if (rr() > 0.38) return null;
  const open: FallSide[] = [];
  if (!w.get(r.gx, r.gy + 1)) open.push("s");
  if (!w.get(r.gx + 1, r.gy)) open.push("e");
  if (!open.length) return null;
  return { side: open[Math.floor(rr() * open.length)], offset: (rr() - 0.5) * 2.2, seed: rr() };
}

function buildObstacles(rooms: PublicRoom[], walk: Walkable): Obstacle[] {
  const out: Obstacle[] = [];
  const P = (x: number, z: number, r: number) => out.push({ x: PLAZA_CENTER[0] + x, z: PLAZA_CENTER[1] + z, r });
  // plaza: arch feet, pool, trees, lamps, stall, fire
  P(0.955, -0.955, 0.45);
  P(-0.955, 0.955, 0.45);
  P(-2.1, -2.1, 1.15);
  for (const [x, z] of [
    [-3.6, -3.6],
    [3.4, -3.9],
    [-3.9, 3.3],
    [4.5, -1.9],
    [-1.2, -4.3],
  ])
    P(x, z, 0.4);
  for (const [x, z] of [
    [3.2, 0.2],
    [0.2, 3.2],
    [-3.2, -0.2],
    [-0.2, -3.2],
  ])
    P(x, z, 0.18);
  P(-1.7, 4.1, 0.55);
  P(-2.75, 4.3, 0.3);
  P(-3.3, 1.6, 0.45);
  for (const r of rooms) {
    const [mx, mz] = roomPoint(r.gx, r.gy, MAINFRAME.u, MAINFRAME.v);
    out.push({ x: mx, z: mz, r: 0.5 });
    const mb = mailboxPoint(r);
    out.push({ x: mb.x, z: mb.z, r: 0.22 });
    if (r.profile.hours) {
      const [bx, bz] = roomPoint(r.gx, r.gy, BOARD.u, BOARD.v);
      out.push({ x: bx, z: bz, r: 0.3 });
    }
    const spec = r.spec;
    if (!spec) continue;
    const wall = spec.walls.back;
    const doors = doorsFor(walk, r);
    // door jambs, so you cannot clip the wall ends
    if (doors.n && (wall === "left" || wall === "both"))
      for (const t of [1.22, 2.78]) {
        const [x, z] = roomPoint(r.gx, r.gy, t, -0.05);
        out.push({ x, z, r: 0.12 });
      }
    if (doors.w && (wall === "right" || wall === "both"))
      for (const t of [1.22, 2.78]) {
        const [x, z] = roomPoint(r.gx, r.gy, -0.05, t);
        out.push({ x, z, r: 0.12 });
      }
    for (let t = 0.1; t <= 3.9; t += 0.45) {
      // leave the doorway open (the gap is 1.4 wide, centred on t = 2)
      const inDoor = Math.abs(t - 2) < 0.95;
      if ((wall === "left" || wall === "both") && !(doors.n && inDoor)) {
        const [x, z] = roomPoint(r.gx, r.gy, t, -0.05);
        out.push({ x, z, r: 0.22 });
      }
      if ((wall === "right" || wall === "both") && !(doors.w && inDoor)) {
        const [x, z] = roomPoint(r.gx, r.gy, -0.05, t);
        out.push({ x, z, r: 0.22 });
      }
    }
    if (r.hasImage) continue;
    for (const p of clearEntrances(spec.props, entrancesFor(walk, r.gx, r.gy), propFoot)) {
      if (p.kind === "rug" || ["monitor", "laptop", "coffee", "books", "radio", "phone", "bottle"].includes(p.kind)) continue;
      const [fw, fd] = PROP_CATALOG[p.kind]?.footprint ?? [0.5, 0.5];
      const [x, z] = roomPoint(r.gx, r.gy, p.u, p.v);
      out.push({ x, z, r: Math.max(fw, fd) * 0.42 });
    }
  }
  return out;
}

/** which soundscape an island gets, from what is in the room */
function ambKind(r: PublicRoom): AmbKind {
  const score: Record<AmbKind, number> = { cafe: 0, keys: 0, studio: 0, water: 0 };
  for (const p of r.spec?.props ?? []) {
    if (["mic", "speaker", "camera", "radio", "tv", "bigscreen"].includes(p.kind)) score.studio += 1.2;
    else if (["coffee", "counter", "fruit", "register", "fridge", "parasol", "stool", "table"].includes(p.kind)) score.cafe += 1;
    else if (["monitor", "laptop", "server", "desk"].includes(p.kind)) score.keys += 1;
    else if (["plant", "tree", "flowers", "bush", "rock"].includes(p.kind)) score.water += 0.8;
  }
  return (Object.entries(score).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(score).sort((a, b) => b[1] - a[1])[0][0] : "keys") as AmbKind;
}

function roomCenter(r: PublicRoom): THREE.Vector3 {
  return new THREE.Vector3(r.gx * CELL, towerHeight(r.net) + 0.4, r.gy * CELL);
}

/* ------------------------------------------------------------------ */

type Walker = {
  pos: THREE.Vector3;
  heading: number;
  path: [number, number][];
  anim: { current: Anim };
  speed: { current: number };
  wait: number;
  onArrive?: () => void;
  stuck: number;
  /** holding a box: walks with the carry clip */
  carry?: boolean;
};

function stepWalker(w: Walker, walk: Walkable, dt: number, run: boolean, input: THREE.Vector2 | null): number {
  let moved = 0;
  const sp = run ? 4.6 : 2.5;
  let dir: THREE.Vector2 | null = null;
  if (input && input.lengthSq() > 0) {
    dir = input.clone().normalize();
    w.path = [];
    w.onArrive = undefined;
  } else if (w.path.length) {
    const [tx, tz] = w.path[0];
    const d = new THREE.Vector2(tx - w.pos.x, tz - w.pos.z);
    const len = d.length();
    if (len < 0.12) {
      w.path.shift();
      if (!w.path.length) {
        const cb = w.onArrive;
        w.onArrive = undefined;
        cb?.();
      }
    } else dir = d.divideScalar(len);
  }
  if (dir) {
    const step = Math.min(sp * dt, w.path.length ? Math.hypot(w.path[0][0] - w.pos.x, w.path[0][1] - w.pos.z) : Infinity);
    let nx = w.pos.x + dir.x * step;
    let nz = w.pos.z + dir.y * step;
    [nx, nz] = walk.collide(nx, nz);
    if (walk.heightAt(nx, nz) === null) {
      // slide along the edge
      if (walk.heightAt(nx, w.pos.z) !== null) nz = w.pos.z;
      else if (walk.heightAt(w.pos.x, nz) !== null) nx = w.pos.x;
      else {
        nx = w.pos.x;
        nz = w.pos.z;
      }
    }
    moved = Math.hypot(nx - w.pos.x, nz - w.pos.z);
    if (w.path.length && moved < step * 0.25) {
      w.stuck += dt;
      if (w.stuck > 0.6) {
        // furniture in the way: skip ahead
        w.stuck = 0;
        w.path.shift();
        if (!w.path.length) {
          const cb = w.onArrive;
          w.onArrive = undefined;
          cb?.();
        }
      }
    } else w.stuck = 0;
    w.pos.x = nx;
    w.pos.z = nz;
    const want = Math.atan2(dir.x, dir.y);
    let diff = want - w.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    w.heading += diff * damp(14, dt);
  }
  const h = walk.heightAt(w.pos.x, w.pos.z);
  if (h !== null) w.pos.y += (h - w.pos.y) * damp(16, dt);
  const anim = w.anim.current;
  if (moved > 0.0005) {
    w.anim.current = run ? "sprint" : w.carry ? "carry" : "walk";
    w.speed.current = run ? 1 : 1.15;
  } else if (anim === "walk" || anim === "sprint" || anim === "carry") {
    w.anim.current = "idle";
    w.speed.current = 1;
  }
  return moved;
}

/* ------------------------------------------------------------------ */

/** start every model download at once; otherwise each Suspense child would fetch in turn */
function preloadAll(rooms: PublicRoom[], avatar: string) {
  const urls = new Set<string>([
    ...DECOR.trees,
    ...DECOR.flowers,
    ...DECOR.grass,
    ...DECOR.bushes,
    ...DECOR.rocks,
    ...DECOR.mushrooms,
    DECOR.lamp,
    DECOR.bench,
    DECOR.parasolB,
    DECOR.fruit,
    DECOR.campfire,
    DECOR.log,
    avatarUrl(avatar),
    ...NPC_SKINS.slice(0, 6).map(avatarUrl),
  ]);
  for (const r of rooms) for (const p of r.spec?.props ?? []) {
    const m = PROP_MODELS[p.kind];
    if (m) urls.add(m.url);
  }
  urls.forEach((u) => useGLTF.preload(u));
}

function World(props: Props & { quality: Quality }) {
  const { rooms, apiRef, reduce } = props;
  useMemo(() => preloadAll(rooms, props.avatar), [rooms, props.avatar]);
  const { camera, gl, size, scene } = useThree();
  const walk = useMemo(() => {
    const w = new Walkable(rooms);
    w.obstacles = buildObstacles(rooms, w);
    return w;
  }, [rooms]);
  const groundAt = useCallback((x: number, z: number) => walk.heightAt(x, z), [walk]);
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  // stable per room, so the memoised islands do not redraw every frame
  const edges = useMemo(() => new Map(rooms.map((r) => [r.id, { doors: doorsFor(walk, r), entrances: entrancesFor(walk, r.gx, r.gy), fall: fallFor(walk, r) }])), [rooms, walk]);

  /* ---------- player ---------- */
  const startRoom = props.start.roomId ? byId.get(props.start.roomId) : null;
  const player = useRef<Walker>(null!);
  if (!player.current) {
    const [sx, sz] = startRoom ? mainframeStand(startRoom.gx, startRoom.gy) : [PLAZA_CENTER[0] + 2.4, PLAZA_CENTER[1] + 2.4];
    player.current = {
      pos: new THREE.Vector3(sx, startRoom ? towerHeight(startRoom.net) : 0, sz),
      heading: startRoom ? Math.PI : Math.PI / 4,
      path: [],
      anim: { current: startRoom ? "idle" : "emote-yes" },
      speed: { current: 1 },
      wait: 0,
      stuck: 0,
    };
  }
  player.current.carry = Boolean(props.carrying);
  const walkedOnce = useRef(false);
  const playerObj = useRef<THREE.Group>(null);
  /** visitors to the plaza arrive by airship; it waits out at sea until the world is showing */
  const arrival = useRef<Arrival | null>(null);
  const arrivalMade = useRef(false);
  if (!arrivalMade.current) {
    arrivalMade.current = true;
    // on the landing page the airship flies the page's route first, and only sets down on boarding
    if (!startRoom && !reduce && !props.landingStops) {
      arrival.current = makeArrival(player.current.pos, Math.PI / 4, 8.5);
      player.current.anim.current = "idle";
    }
  }
  const home = useMemo(() => player.current.pos.clone(), []);
  /** the landing route: where the airship is at each stop, and how the camera frames it */
  const route = useMemo(() => {
    const stops = props.landingStops;
    if (!stops?.length) return null;
    const b = walk.bounds();
    const centre = new THREE.Vector3(b.cx, 0, b.cz);
    const dock = makeArrival(home, Math.PI / 4, 1).dock;
    const phone = size.width < 720;
    type Way = { ship: THREE.Vector3; look: THREE.Vector3; yaw: number; pitch: number; dist: number };
    const ways: Way[] = stops.map((s, i): Way => {
      const yaw = Math.PI / 4 + (i % 2 ? 0.32 : -0.28);
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      if (s.kind === "sea") {
        // far out over the cloud sea, the whole archipelago waiting below
        const ship = centre.clone().addScaledVector(right, phone ? -(b.r * 0.45 + 4) : -(b.r + 10)).add(new THREE.Vector3(0, 13, 0));
        return { ship, look: ship.clone().lerp(centre, phone ? 0.45 : 0.62), yaw: Math.PI / 4 - 0.5, pitch: 0.48, dist: (b.r * 1.7 + 30) * (phone ? 1.4 : 1) };
      }
      if (s.kind === "plaza") {
        // the last stop matches the arrival's own framing, so boarding is one continuous move
        const ship = dock.clone().addScaledVector(new THREE.Vector3(Math.cos(Math.PI / 4), 0, -Math.sin(Math.PI / 4)), -7).add(new THREE.Vector3(0, 3.2, 0));
        return { ship, look: ship.clone().add(new THREE.Vector3(0, 1.3, 0)), yaw: Math.PI / 4 - 0.45, pitch: PITCH, dist: size.width < 720 ? 27 : 21 };
      }
      const r = byId.get(s.roomId);
      const top = r ? towerHeight(r.net) : 0;
      const c = r ? new THREE.Vector3(r.gx * CELL, top, r.gy * CELL) : centre.clone();
      // beside and above the island, so both are in the shot
      const ship = c.clone().addScaledVector(right, 3.1).add(new THREE.Vector3(0, 3.8, 0));
      // phones read the page below the picture, so keep the airship nearer the middle of the shot
      return { ship, look: ship.clone().lerp(c, phone ? 0.22 : 0.4), yaw, pitch: 0.56, dist: phone ? 34 : 24 };
    });
    const curve = new THREE.CatmullRomCurve3(
      ways.map((w) => w.ship),
      false,
      "centripetal",
    );
    return { ways, curve, dock };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.landingStops, byId, walk, home, size.width]);
  const lp = useRef({ p: 0, on: false, vo: 0 });
  const ship = useRef(new THREE.Vector3());
  const shipHeading = useRef(0);
  const shipScale = useRef(0);
  const readyAt = useRef(0);
  const onReadyProp = props.onReady;
  const onReadyAll = useCallback(() => {
    readyAt.current = performance.now();
    onReadyProp();
  }, [onReadyProp]);
  const keys = useRef(new Set<string>());
  const stepAcc = useRef(0);
  const lastRoom = useRef<string | null>(startRoom?.id ?? null);
  const lastNear = useRef<string | null>(null);

  /* ---------- lantern bird ---------- */
  const lanternTargets = useMemo(
    () =>
      (props.lantern?.ids ?? []).flatMap((id, i): LanternTarget[] => {
        const r = byId.get(id);
        return r ? [{ id, name: r.profile.name, rank: i + 1, pos: new THREE.Vector3(r.gx * CELL, towerHeight(r.net), r.gy * CELL) }] : [];
      }),
    [props.lantern, byId],
  );
  // it lifts off from wherever the visitor is standing when they ask
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lanternStart = useMemo(() => player.current.pos.clone(), [props.lantern]);

  /* ---------- camera ---------- */
  const bounds = useMemo(() => walk.bounds(), [walk]);
  const focusRoomObj = props.focusId ? (rooms.find((r) => r.id === props.focusId) ?? null) : null;
  const swapId = focusRoomObj ? props.life?.swap.get(focusRoomObj.id) : undefined;
  const swapPartnerObj = swapId ? (rooms.find((r) => r.id === swapId) ?? null) : null;
  const raysAt = useMemo((): [number, number] => [bounds.cx, bounds.cz], [bounds]);
  const overviewDist = useCallback(() => {
    const aspect = size.width / Math.max(1, size.height);
    const vt = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const fit = Math.max(bounds.r / vt, bounds.r / (vt * aspect)) * 0.92;
    // phones: crop the outer plots so the islands stay big enough to tap
    return THREE.MathUtils.clamp(fit * (size.width < 720 ? 0.62 : 1), 24, 150);
  }, [bounds, size]);
  const roomDist = useCallback(() => (size.width < 720 ? 19 : 14.5), [size.width]);
  const cam = useRef({
    mode: (startRoom ? "room" : "overview") as CamMode,
    target: startRoom ? roomCenter(startRoom) : new THREE.Vector3(bounds.cx, 0, bounds.cz),
    want: startRoom ? roomCenter(startRoom) : new THREE.Vector3(bounds.cx, 0, bounds.cz),
    dist: 60,
    wantDist: 60,
    yaw: Math.PI / 4,
    wantYaw: Math.PI / 4,
    focus: startRoom?.id ?? null,
    intro: !startRoom,
  });
  const fp = useRef({ on: false, yaw: 0, pitch: -0.12, bob: 0, fov: FOV });
  const cine = useRef<{ shots: Shot[]; t: number; i: number } | null>(null);
  const cineHome = useRef(new THREE.Vector3());
  const cinePos = useMemo(() => new THREE.Vector3(), []);
  const cineLook = useMemo(() => new THREE.Vector3(), []);
  const cineOff = useMemo(() => new THREE.Vector3(), []);
  const dofRef = useRef<DepthOfFieldEffect>(null);
  // the effects stack changes with the view (tilt-shift only over the whole map)
  const [viewMode, setViewMode] = useState<CamMode>(startRoom ? "room" : "overview");
  const distRef = useMemo(() => ({ get current() { return cam.current.dist; } }) as React.RefObject<number>, []);
  const setMode = useCallback(
    (m: CamMode) => {
      if (cam.current.mode !== m) {
        cam.current.mode = m;
        props.onMode(m);
        setViewMode(m);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.onMode],
  );

  // first frame distances depend on the canvas size
  const sized = useRef(false);
  useEffect(() => {
    if (sized.current || !size.width) return;
    sized.current = true;
    const c = cam.current;
    if (startRoom) {
      c.dist = c.wantDist = roomDist();
    } else if (arrival.current) {
      // frame the airship out over the sea, then ride along with it
      c.intro = false;
      c.mode = "follow";
      props.onMode("follow");
      setViewMode("follow");
      c.target.copy(arrival.current.from);
      c.want.copy(arrival.current.from);
      c.dist = c.wantDist = size.width < 720 ? 27 : 21;
      c.yaw = c.wantYaw = Math.PI / 4 - 0.45;
    } else {
      // the intro: start high over the clouds and glide down onto the plaza
      c.wantDist = overviewDist();
      c.dist = reduce ? c.wantDist : c.wantDist * 1.9;
      c.yaw = reduce ? c.wantYaw : c.wantYaw - 0.9;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, startRoom, roomDist, overviewDist, reduce]);

  /** long trips are made by hot-air balloon: lift off, sail over the clouds, land at the island */
  const ride = useRef<{ from: THREE.Vector3; to: THREE.Vector3; u: number; dur: number; onArrive?: () => void; focus: string | null; burned: boolean } | null>(null);
  const balloonScale = useRef(0);
  const balloonObj = useRef<THREE.Group>(null);

  const walkPlayerTo = useCallback(
    (x: number, z: number, onArrive?: () => void) => {
      const p = player.current;
      const route = walk.path([p.pos.x, p.pos.z], [x, z]);
      let len = 0;
      let px = p.pos.x,
        pz = p.pos.z;
      for (const [a, b] of route) {
        len += Math.hypot(a - px, b - pz);
        px = a;
        pz = b;
      }
      // still on the way in: the airship has the wheel
      if (arrival.current && !arrival.current.landed) return;
      if (len > 16 && !reduce && !cine.current) {
        const h = walk.heightAt(x, z) ?? 0;
        ride.current = { from: p.pos.clone(), to: new THREE.Vector3(x, h, z), u: 0, dur: THREE.MathUtils.clamp(len / 6.5, 4.5, 9), onArrive, focus: cam.current.focus, burned: false };
        p.path = [];
        p.onArrive = undefined;
        p.anim.current = "idle";
        sound.burner(1.3);
        fx.emit({ type: "did", what: "balloon" });
        if (!fp.current.on) {
          setMode("follow");
          cam.current.wantDist = Math.max(cam.current.wantDist, size.width < 720 ? 24 : 19);
        }
        return;
      }
      if (len > 34) {
        // reduced motion: hop over in a puff of cloud
        const h = walk.heightAt(x, z) ?? 0;
        p.pos.set(x, h, z);
        p.path = [];
        p.onArrive = undefined;
        sound.play("whoosh", 0.5);
        poof.current = { x, y: h, z, t: 0 };
        onArrive?.();
        return;
      }
      p.path = route;
      p.onArrive = onArrive;
    },
    [walk, reduce, setMode, size.width],
  );

  const poof = useRef<{ x: number; y: number; z: number; t: number } | null>(null);

  const focusRoom = useCallback(
    (id: string, opts: { instant?: boolean; walk?: boolean } = {}) => {
      const r = byId.get(id);
      if (!r) return;
      const c = cam.current;
      c.want.copy(roomCenter(r));
      // phones: the room card covers the bottom third, so frame the island higher
      if (size.width < 720) c.want.add(new THREE.Vector3(Math.sin(c.wantYaw), 0, Math.cos(c.wantYaw)).multiplyScalar(2.6));
      c.wantDist = roomDist();
      c.focus = id;
      c.intro = false;
      setMode("room");
      if (opts.instant || reduce) {
        c.target.copy(c.want);
        c.dist = c.wantDist;
      }
      if (opts.walk !== false) {
        const [sx, sz] = roomPoint(r.gx, r.gy, 2.6, 2.9);
        if (walk.roomAt(player.current.pos.x, player.current.pos.z) !== id) walkPlayerTo(sx, sz);
      }
    },
    [byId, roomDist, reduce, setMode, walk, walkPlayerTo, size.width],
  );

  const focusRoomRef = useRef(focusRoom);
  focusRoomRef.current = focusRoom;

  const goToMainframe = useCallback(
    (id: string) => {
      const r = byId.get(id);
      if (!r) return;
      const [sx, sz] = mainframeStand(r.gx, r.gy);
      walkPlayerTo(sx, sz, () => {
        player.current.heading = Math.PI;
        player.current.anim.current = "interact-right";
        setTimeout(() => {
          if (player.current.anim.current === "interact-right") player.current.anim.current = "idle";
        }, 900);
      });
    },
    [byId, walkPlayerTo],
  );

  /* ---------- emotes ---------- */
  const [bubble, setBubble] = useState<{ text: string; key: number } | null>(null);
  useEffect(() => {
    if (!bubble) return;
    const t = setTimeout(() => setBubble(null), bubble.text.length > 8 ? 5000 : 2200);
    return () => clearTimeout(t);
  }, [bubble]);
  // your own line in island chat floats over your head too
  useEffect(() => fx.on((e) => e.type === "say" && e.actor === "me" && setBubble({ text: e.text.length > 60 ? `${e.text.slice(0, 58)}…` : e.text, key: Date.now() })), []);
  const onEmoteRef = useRef(props.onEmote);
  onEmoteRef.current = props.onEmote;
  const doEmote = useCallback((e: Emote) => {
    if (ride.current || cine.current) return;
    const p = player.current;
    p.path = [];
    p.onArrive = undefined;
    const anim = EMOTE_ANIM[e];
    p.anim.current = anim;
    const text = EMOTES.find((x) => x.id === e)?.bubble;
    if (text) setBubble({ text, key: Date.now() });
    if (e !== "sit") setTimeout(() => p.anim.current === anim && (p.anim.current = "idle"), e === "cheer" ? 1000 : 1500);
    sound.play(e === "cheer" ? "pluck" : "select", 0.35);
    onEmoteRef.current(e);
  }, []);
  const emoteRef = useRef(doEmote);
  emoteRef.current = doEmote;

  useImperativeHandle(
    apiRef,
    () => ({
      focusRoom,
      overview: (instant) => {
        const c = cam.current;
        c.want.set(bounds.cx, 0, bounds.cz);
        c.wantDist = overviewDist();
        c.focus = null;
        setMode("overview");
        if (instant || reduce) {
          c.target.copy(c.want);
          c.dist = c.wantDist;
        }
      },
      zoom: (f) => {
        const c = cam.current;
        c.wantDist = THREE.MathUtils.clamp(c.wantDist / f, 6, 160);
      },
      rotate: (d) => {
        cam.current.wantYaw += d;
      },
      follow: () => setMode("follow"),
      snapshot: (type = "image/jpeg") => {
        try {
          return gl.domElement.toDataURL(type, 0.82);
        } catch {
          return null;
        }
      },
      player: () => ({ x: player.current.pos.x, z: player.current.pos.z }),
      emote: doEmote,
    }),
    [focusRoom, bounds, overviewDist, reduce, setMode, gl, doEmote],
  );

  /* ---------- input: pan, pinch, wheel, keys ---------- */
  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch = 0;
    let rotating = false;
    const worldPerPx = () => (2 * cam.current.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / el.clientHeight;
    const pan = (dx: number, dy: number) => {
      const c = cam.current;
      const k = worldPerPx();
      const yaw = c.yaw;
      // screen right and screen-up projected on the ground
      const rx = Math.cos(yaw),
        rz = -Math.sin(yaw);
      const fx = -Math.sin(yaw),
        fz = -Math.cos(yaw);
      const up = 1 / Math.sin(PITCH);
      c.want.x -= (rx * dx - fx * dy * up) * k;
      c.want.z -= (rz * dx - fz * dy * up) * k;
      c.target.x -= (rx * dx - fx * dy * up) * k;
      c.target.z -= (rz * dx - fz * dy * up) * k;
      setMode("free");
    };
    const down = (e: PointerEvent) => {
      sound.unlock();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        moved = 0;
        rotating = e.button === 2 || e.shiftKey;
      }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      if (cine.current) return;
      if (fp.current.on && pointers.size === 1) {
        const cur = { x: e.clientX, y: e.clientY };
        pointers.set(e.pointerId, cur);
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved < 4) return;
        fp.current.yaw -= dx * 0.0055;
        fp.current.pitch = THREE.MathUtils.clamp(fp.current.pitch - dy * 0.0045, -1.2, 1.1);
        return;
      }
      const cur = { x: e.clientX, y: e.clientY };
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const before = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        pointers.set(e.pointerId, cur);
        const [a2, b2] = [...pointers.values()];
        const d = Math.hypot(a2.x - b2.x, a2.y - b2.y);
        if (pinch > 0) {
          cam.current.wantDist = THREE.MathUtils.clamp(cam.current.wantDist * (pinch / d), 6, 160);
          cam.current.dist = cam.current.wantDist;
        }
        pinch = d;
        pan((a2.x + b2.x) / 2 - before.x, (a2.y + b2.y) / 2 - before.y);
        moved += 20;
        return;
      }
      pointers.set(e.pointerId, cur);
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 6) return;
      if (rotating) {
        cam.current.wantYaw -= dx * 0.008;
        cam.current.yaw = cam.current.wantYaw;
      } else pan(dx, dy);
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (cine.current) return;
      if (fp.current.on) {
        // scrolling out of your own eyes drops you back into third person
        if (e.deltaY > 30) onExitFp.current();
        return;
      }
      const c = cam.current;
      c.wantDist = THREE.MathUtils.clamp(c.wantDist * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0012)), 6, 160);
    };
    const ctx = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", ctx);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", ctx);
    };
  }, [gl, setMode]);
  const onExitFp = useRef(props.onExitFirstPerson);
  onExitFp.current = props.onExitFirstPerson;

  useEffect(() => {
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.closest?.("input, textarea, select, [contenteditable]");
    const kd = (e: KeyboardEvent) => {
      if (typing(e) || props.frozen) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) {
        if (k.startsWith("arrow")) e.preventDefault();
        keys.current.add(k);
        sound.unlock();
      }
      if (fp.current.on) {
        if (k === "q") fp.current.yaw += Math.PI / 4;
        if (k === "e" && !lastNear.current) fp.current.yaw -= Math.PI / 4;
      } else {
        if (k === "q") cam.current.wantYaw += Math.PI / 4;
        if (k === "e" && !lastNear.current) cam.current.wantYaw -= Math.PI / 4;
      }
      if ((k === "e" || k === "enter") && lastNear.current) props.onOpenProfile(lastNear.current);
      const em = EMOTES.find((x) => x.key === k);
      if (em && !e.repeat && !e.metaKey && !e.ctrlKey) emoteRef.current(em.id);
      if (k === " " && !e.repeat) {
        e.preventDefault();
        player.current.anim.current = "emote-yes";
        setTimeout(() => player.current.anim.current === "emote-yes" && (player.current.anim.current = "idle"), 1300);
      }
    };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
    };
  }, [props.frozen, props.onOpenProfile, props]);

  /* ---------- first person on / off ---------- */
  useEffect(() => {
    const f = fp.current;
    const c = cam.current;
    const p = player.current;
    if (props.firstPerson && !f.on) {
      f.on = true;
      // keep looking the way the camera already was, so switching does not spin you round
      f.yaw = c.yaw + Math.PI;
      f.pitch = -0.12;
      setMode("follow");
    } else if (!props.firstPerson && f.on) {
      f.on = false;
      // land the third-person camera behind where you were looking
      c.yaw = c.wantYaw = f.yaw + Math.PI;
      c.target.set(p.pos.x, p.pos.y + 0.5, p.pos.z);
      c.want.copy(c.target);
      c.dist = 4;
      c.wantDist = size.width < 720 ? 17 : 13;
      setMode("follow");
    }
  }, [props.firstPerson, setMode, size.width]);

  /* ---------- the onboarding film ---------- */
  const followPose = useCallback(() => {
    const p = player.current.pos;
    const look = new THREE.Vector3(p.x, p.y + 0.5, p.z);
    const d = size.width < 720 ? 17 : 13;
    const yaw = Math.PI / 4;
    const pos = look.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(PITCH) * d, Math.sin(PITCH) * d, Math.cos(yaw) * Math.cos(PITCH) * d));
    return { pos, look, fov: FOV, d, yaw };
  }, [size.width]);
  const endCinema = useCallback(() => {
    if (!cine.current) return;
    cine.current = null;
    const f = followPose();
    const c = cam.current;
    c.intro = false;
    c.focus = null;
    c.target.copy(f.look);
    c.want.copy(f.look);
    c.dist = c.wantDist = f.d;
    c.yaw = c.wantYaw = f.yaw;
    setMode("follow");
    const pc = camera as THREE.PerspectiveCamera;
    pc.fov = FOV;
    pc.updateProjectionMatrix();
    sound.setBoost(1);
  }, [followPose, setMode, camera]);
  const onCinemaEnd = useRef(props.onCinemaEnd);
  onCinemaEnd.current = props.onCinemaEnd;
  const onCinemaShot = useRef(props.onCinemaShot);
  onCinemaShot.current = props.onCinemaShot;
  useEffect(() => {
    if (props.cinemaKey > 0) {
      const ar = arrival.current;
      if (ar && !ar.landed) player.current.pos.copy(ar.to);
      arrival.current = null;
      shipScale.current = 0;
      cineHome.current.copy(player.current.pos);
      const f = followPose();
      const shots = buildShots(rooms, walk, player.current.pos, props.playerName, { pos: f.pos, look: f.look, fov: FOV });
      cine.current = { shots, t: 0, i: -1 };
      player.current.path = [];
      player.current.heading = Math.PI / 4;
      sound.setBoost(1.5);
    } else endCinema();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.cinemaKey]);

  /* ---------- the frame loop ---------- */
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const listener = useRef(new THREE.Vector3());
  const ambT = useRef(0);
  const kinds = useMemo(() => new Map(rooms.map((r) => [r.id, ambKind(r)])), [rooms]);
  const rainCenter = useMemo(() => ({ current: cam.current.target }), []);
  const fireflySpots = useMemo<[number, number, number][]>(
    () => [[PLAZA_CENTER[0], 0, PLAZA_CENTER[1]], [PLAZA_CENTER[0] - 2, 0, PLAZA_CENTER[1] + 2], ...rooms.map((r) => [r.gx * CELL, towerHeight(r.net), r.gy * CELL] as [number, number, number])],
    [rooms],
  );
  // launches this week: a firework over the island now and then
  useEffect(() => {
    const lit = rooms.filter((r) => r.beacon);
    if (!lit.length || reduce) return;
    const fire = () => !document.hidden && fx.emit({ type: "firework", roomId: lit[Math.floor(Math.random() * lit.length)].id });
    const t1 = setTimeout(fire, 9000);
    const t2 = setInterval(fire, 40000);
    return () => {
      clearTimeout(t1);
      clearInterval(t2);
    };
  }, [rooms, reduce]);
  // the cloud whale: if the visitor has been idle on the overview, turn the view gently toward it
  const lastInput = useRef(0);
  useEffect(() => {
    const mark = () => void (lastInput.current = performance.now());
    const evs = ["pointerdown", "wheel", "keydown", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, mark));
  }, []);
  const nudge = useRef<{ to: number; from: number; until: number } | null>(null);
  const onWhale = useCallback(
    (pos: THREE.Vector3) => {
      fx.emit({ type: "whale-seen" });
      const c = cam.current;
      if (reduce || c.mode !== "overview" || fp.current.on || cine.current || ride.current) return;
      if (performance.now() - lastInput.current < 8000) return;
      // the camera sits at yaw, looking back toward the target: put the whale in front
      const want = Math.atan2(pos.x - c.target.x, pos.z - c.target.z) + Math.PI;
      let d = want - c.wantYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      nudge.current = { to: c.wantYaw + THREE.MathUtils.clamp(d, -0.9, 0.9), from: performance.now(), until: performance.now() + 9000 };
    },
    [reduce],
  );
  const poofRef = useRef<THREE.Mesh>(null);
  const input = useMemo(() => new THREE.Vector2(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const c = cam.current;
    const p = player.current;

    // keyboard direction relative to the camera
    input.set(0, 0);
    const k = keys.current;
    if (!props.frozen) {
      const f = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
      const s = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
      if (fp.current.on) {
        const y = fp.current.yaw;
        // arrows turn, W/S walk, A/D step sideways
        const turn = (k.has("arrowleft") ? 1 : 0) - (k.has("arrowright") ? 1 : 0);
        fp.current.yaw += turn * 2.2 * dt;
        const fw = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
        const st = (k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0);
        const fx = Math.sin(y),
          fz = Math.cos(y);
        // screen-right of a camera facing (fx, fz) is (-fz, fx)
        input.set(fx * fw - fz * st, fz * fw + fx * st);
      } else if (f || s) {
        const fx = -Math.sin(c.yaw),
          fz = -Math.cos(c.yaw);
        const rx = Math.cos(c.yaw),
          rz = -Math.sin(c.yaw);
        input.set(fx * f + rx * s, fz * f + rz * s);
        if (c.mode !== "follow") {
          c.intro = false;
          setMode("follow");
          c.wantDist = Math.min(c.wantDist, size.width < 720 ? 17 : 13);
        }
      }
    }
    const run = k.has("shift") || (p.path.length > 0 && Math.hypot(p.path[p.path.length - 1][0] - p.pos.x, p.path[p.path.length - 1][1] - p.pos.z) > 9);
    // the landing page: the airship flies the route as the page scrolls, with the visitor aboard
    let aboard = false;
    let landingCam = false;
    const lpS = lp.current;
    if (route && landing.on && !landing.board) {
      lpS.on = true;
      aboard = true;
      landingCam = true;
      const n = route.ways.length;
      const goal = THREE.MathUtils.clamp(landing.p, 0, n - 1);
      const before = lpS.p;
      lpS.p += (goal - lpS.p) * (reduce ? 1 : damp(2.4, dt));
      landing.speed = Math.abs(lpS.p - before) / Math.max(dt, 1e-3);
      const u = THREE.MathUtils.clamp(lpS.p / (n - 1), 0, 1);
      route.curve.getPoint(u, ship.current);
      const now = performance.now() / 1000;
      ship.current.y += Math.sin(now * 1.6) * 0.07;
      const tan = route.curve.getTangent(THREE.MathUtils.clamp(u, 0.002, 0.998));
      shipHeading.current = Math.atan2(tan.x, tan.z);
      shipScale.current = 1;
      p.pos.copy(ship.current);
      p.heading = shipHeading.current;
      p.path = [];
      if (p.anim.current !== "idle") p.anim.current = "idle";
    } else if (route && landing.board && lpS.on) {
      // climbing aboard: hand the airship to a short arrival from here down to the plaza
      lpS.on = false;
      const a = makeArrival(home, Math.PI / 4, reduce ? 0.5 : 4.4);
      // airshipAt lifts the ship by 2.2 at the start of a flight
      a.from.copy(ship.current).add(new THREE.Vector3(0, -2.2, 0));
      a.ctrl.copy(a.from).lerp(a.dock, 0.55).add(new THREE.Vector3(0, 2.6, 0));
      const tn = a.dock.clone().sub(a.ctrl);
      a.dockHeading = Math.atan2(tn.x, tn.z);
      a.going = true;
      arrival.current = a;
      c.intro = false;
      setMode("follow");
      sound.play("whoosh", 0.5);
    }
    const ar = arrival.current;
    if (ar) {
      if (!ar.going && readyAt.current && performance.now() > readyAt.current + 900 && !props.frozen && !cine.current && props.cinemaKey === 0) {
        ar.going = true;
        sound.play("whoosh", 0.4);
      }
      if (ar.going) ar.t += dt;
      shipHeading.current = airshipAt(ar, ar.t, ship.current);
      shipScale.current = airshipScale(ar, ar.t);
      if (!ar.landed) {
        aboard = true;
        const st = riderAt(ar, ar.t, ship.current, p.pos);
        p.path = [];
        p.onArrive = undefined;
        if (st === "ride") {
          p.heading = shipHeading.current;
          p.anim.current = "idle";
        } else if (st === "hop") {
          if (!ar.hopped) {
            ar.hopped = true;
            p.anim.current = "jump";
            sound.play("toss", 0.5);
          }
          p.heading = Math.atan2(ar.to.x - ar.dock.x, ar.to.z - ar.dock.z);
        } else {
          ar.landed = true;
          p.pos.copy(ar.to);
          p.anim.current = "emote-yes";
          sound.play("land", 0.6);
          sound.play("arrive", 0.4);
          setTimeout(() => p.anim.current === "emote-yes" && (p.anim.current = "idle"), 1700);
          if (c.mode === "follow" && !cine.current) c.wantDist = size.width < 720 ? 17 : 13;
        }
        if (c.mode === "follow" && !cine.current && !ar.landed) {
          // swing round as it comes in, so it sails across the view
          const u = Math.min(1, ar.t / ar.dur);
          c.wantYaw = Math.PI / 4 - 0.45 * (1 - u * u);
          c.wantDist = (size.width < 720 ? 27 : 21) - u * u * 4;
        }
      }
      if (ar.t > ar.dur + LEAVE) {
        arrival.current = null;
        shipScale.current = 0;
      }
    }
    const rd = ride.current;
    if (rd) {
      rd.u += dt / rd.dur;
      const u = Math.min(1, rd.u);
      const s = THREE.MathUtils.smootherstep(u, 0.14, 0.86);
      const dx = rd.to.x - rd.from.x,
        dz = rd.to.z - rd.from.z;
      p.pos.x = rd.from.x + dx * s;
      p.pos.z = rd.from.z + dz * s;
      const lift = Math.pow(Math.sin(Math.PI * THREE.MathUtils.clamp((u - 0.03) / 0.93, 0, 1)), 0.65) * (7 + Math.hypot(dx, dz) * 0.06);
      p.pos.y = rd.from.y + (rd.to.y - rd.from.y) * s + lift + Math.sin(u * 40) * 0.04 * Math.min(1, lift);
      if (s > 0.02 && s < 0.98) {
        let diff = Math.atan2(dx, dz) - p.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        p.heading += diff * damp(2, dt);
      }
      balloonScale.current = THREE.MathUtils.clamp(Math.min(u / 0.05, (1 - u) / 0.05), 0, 1);
      if (!rd.burned && u > 0.5) {
        rd.burned = true;
        sound.burner(0.9);
      }
      if (u >= 1) {
        ride.current = null;
        balloonScale.current = 0;
        p.pos.copy(rd.to);
        poof.current = { x: rd.to.x, y: rd.to.y, z: rd.to.z, t: 0 };
        sound.play("land", 0.6);
        rd.onArrive?.();
        if (rd.focus && rd.focus === cam.current.focus && byId.get(rd.focus) && !fp.current.on) focusRoomRef.current(rd.focus, { walk: false });
      }
    }
    if (balloonObj.current) {
      balloonObj.current.position.copy(p.pos);
      balloonObj.current.rotation.y = p.heading;
    }
    const moved = rd || aboard ? 0 : stepWalker(p, walk, dt, run, rd ? null : input);
    if (moved > 0) {
      if (!walkedOnce.current && !cine.current) {
        walkedOnce.current = true;
        fx.emit({ type: "did", what: "walk" });
      }
      stepAcc.current += moved;
      if (stepAcc.current > (run ? 0.75 : 0.55)) {
        stepAcc.current = 0;
        const onIsland = Math.abs(p.pos.x - Math.round(p.pos.x / CELL) * CELL) <= HALF && Math.abs(p.pos.z - Math.round(p.pos.z / CELL) * CELL) <= HALF;
        const inPlaza = p.pos.x > -HALF && p.pos.x < CELL + HALF && p.pos.z > -HALF && p.pos.z < CELL + HALF;
        sound.step(onIsland || inPlaza ? "grass" : "wood");
      }
    }
    if (fp.current.on) {
      p.heading = fp.current.yaw;
      fp.current.bob += moved * 7;
    }
    if (playerObj.current) {
      playerObj.current.position.copy(p.pos);
      playerObj.current.rotation.y = p.heading;
      playerObj.current.visible = !fp.current.on;
    }

    // which island am I on, and am I at its mainframe?
    const here = rd || aboard ? lastRoom.current : walk.roomAt(p.pos.x, p.pos.z);
    if (here !== lastRoom.current) {
      lastRoom.current = here;
      props.onEnterRoom(here);
      if (here && c.mode === "follow") c.focus = here;
    }
    let near: string | null = null;
    if (here) {
      const r = byId.get(here)!;
      const [mx, mz] = mainframeStand(r.gx, r.gy);
      if (Math.hypot(mx - p.pos.x, mz - p.pos.z) < 1.25) near = here;
    }
    if (near !== lastNear.current) {
      lastNear.current = near;
      props.onNear(near);
      if (near) sound.play("pluck", 0.5);
    }

    // camera
    const pc = camera as THREE.PerspectiveCamera;
    const cv = cine.current;
    // on the landing the camera is shifted so the airship flies beside the page's text
    {
      const want = route && landing.on && !landing.board ? 1 : 0;
      lpS.vo += (want - lpS.vo) * (reduce ? 1 : damp(landing.board ? 1.4 : 4, dt));
      if (lpS.vo > 0.002) {
        const w = size.width,
          h = size.height;
        if (w < 720) pc.setViewOffset(w, h, 0, h * 0.17 * lpS.vo, w, h);
        else pc.setViewOffset(w, h, -w * 0.21 * lpS.vo, 0, w, h);
      } else if (pc.view?.enabled) pc.clearViewOffset();
    }
    if (landingCam && route) {
      const n = route.ways.length;
      const i = Math.min(n - 2, Math.max(0, Math.floor(lpS.p)));
      const f = THREE.MathUtils.smootherstep(lpS.p - i, 0, 1);
      const A = route.ways[i],
        B = route.ways[Math.min(n - 1, i + 1)];
      const yaw = A.yaw + (B.yaw - A.yaw) * f;
      const pitch = A.pitch + (B.pitch - A.pitch) * f;
      const dist = A.dist + (B.dist - A.dist) * f;
      // the look point rides with the airship, offset towards what each stop is showing
      const offA = A.look.clone().sub(A.ship);
      const offB = B.look.clone().sub(B.ship);
      const look = ship.current.clone().add(offA.lerp(offB, f));
      camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, look.y + Math.sin(pitch) * dist, look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
      camera.lookAt(look);
      if (pc.fov !== FOV || pc.near !== 0.5) {
        pc.fov = FOV;
        pc.near = 0.5;
        pc.updateProjectionMatrix();
      }
      c.target.copy(look);
      c.want.copy(look);
      c.dist = c.wantDist = dist;
      c.yaw = c.wantYaw = yaw;
      // where the gondola is on screen, for the boarding card that hangs from it
      camera.updateMatrixWorld();
      const g = ship.current.clone().project(camera);
      landing.gx = ((g.x + 1) / 2) * size.width;
      landing.gy = ((1 - g.y) / 2) * size.height;
    } else if (cv) {
      cv.t += rawDt;
      let acc = 0;
      let i = 0;
      while (i < cv.shots.length && acc + cv.shots[i].dur <= cv.t) acc += cv.shots[i++].dur;
      if (i >= cv.shots.length) {
        endCinema();
        onCinemaEnd.current();
        return;
      }
      const shot = cv.shots[i];
      if (i !== cv.i) {
        cv.i = i;
        onCinemaShot.current(i, cv.shots.length, shot.dur, shot.caption);
        if (shot.blimp && !reduce) {
          const a = makeArrival(cineHome.current, Math.PI / 4, shot.dur - 2.6);
          a.going = true;
          arrival.current = a;
          sound.play("whoosh", 0.4);
        }
        if (shot.sfx) sound.play(shot.sfx, 0.55);
      }
      const fov = sampleShot(shot, (cv.t - acc) / shot.dur, cinePos, cineLook);
      if (shot.blimp) {
        // the shot is framed on the landing spot: carry it along with the rider
        cineOff.subVectors(p.pos, cineHome.current);
        cinePos.add(cineOff);
        cineLook.add(cineOff);
      }
      camera.position.copy(cinePos);
      camera.lookAt(cineLook);
      if (Math.abs(pc.fov - fov) > 0.01 || pc.near !== 0.3) {
        pc.fov = fov;
        pc.near = 0.3;
        pc.updateProjectionMatrix();
      }
      c.target.copy(cineLook);
      c.dist = cinePos.distanceTo(cineLook);
      dofRef.current?.target?.copy(cineLook);
    } else if (fp.current.on) {
      const f = fp.current;
      const eye = new THREE.Vector3(p.pos.x + Math.sin(f.yaw) * 0.1, p.pos.y + 0.84 + Math.sin(f.bob) * 0.025, p.pos.z + Math.cos(f.yaw) * 0.1);
      camera.position.copy(eye);
      camera.lookAt(eye.x + Math.sin(f.yaw) * Math.cos(f.pitch), eye.y + Math.sin(f.pitch), eye.z + Math.cos(f.yaw) * Math.cos(f.pitch));
      f.fov += (68 - f.fov) * damp(6, dt);
      if (Math.abs(pc.fov - f.fov) > 0.01 || pc.near !== 0.05) {
        pc.fov = f.fov;
        pc.near = 0.05;
        pc.updateProjectionMatrix();
      }
      c.target.set(p.pos.x, p.pos.y, p.pos.z);
      c.dist = 6;
    } else {
      if (pc.fov !== FOV || pc.near !== 0.5) {
        pc.fov += (FOV - pc.fov) * damp(6, dt);
        if (Math.abs(pc.fov - FOV) < 0.05) pc.fov = FOV;
        pc.near = 0.5;
        pc.updateProjectionMatrix();
        fp.current.fov = pc.fov;
      }
    if (c.mode === "follow") c.want.set(p.pos.x, p.pos.y + (aboard ? 1.3 : 0.5), p.pos.z);
    const kk = reduce ? 1 : damp(c.intro ? 1.1 : 3.6, dt);
    c.target.lerp(c.want, kk);
    c.dist += (c.wantDist - c.dist) * (reduce ? 1 : damp(c.intro ? 0.9 : 3.2, dt));
    const nu = nudge.current;
    if (nu) {
      if (performance.now() > nu.until || lastInput.current > nu.from || c.mode !== "overview") nudge.current = null;
      else c.wantYaw += (nu.to - c.wantYaw) * Math.min(1, dt * 0.45);
    }
    c.yaw += (c.wantYaw - c.yaw) * (reduce ? 1 : damp(c.intro ? 0.9 : 5, dt));
    if (c.intro && Math.abs(c.dist - c.wantDist) < 0.5) c.intro = false;
    const cp = Math.cos(PITCH) * c.dist;
    camera.position.set(c.target.x + Math.sin(c.yaw) * cp, c.target.y + Math.sin(PITCH) * c.dist, c.target.z + Math.cos(c.yaw) * cp);
    camera.lookAt(c.target);
    }

    // fog thins as you pull back so the far islands never wash out
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = c.dist * 0.9 + 12;
      scene.fog.far = c.dist * 2.6 + 90;
    }

    // the sun's shadow box follows the camera target
    if (sun.current) {
      const span = THREE.MathUtils.clamp(c.dist * 0.55, 12, 60);
      sun.current.position.copy(c.target).addScaledVector(SUN_DIR, 60).add(new THREE.Vector3(0, 30, 0));
      sun.current.target.position.copy(c.target);
      sun.current.target.updateMatrixWorld();
      const sc = sun.current.shadow.camera;
      if (sc.right !== span) {
        sc.left = -span;
        sc.right = span;
        sc.top = span;
        sc.bottom = -span;
        sc.updateProjectionMatrix();
      }
    }

    // island soundscapes: louder the closer you stand
    const L = fp.current.on || c.mode === "follow" || cv ? (cv ? c.target : p.pos) : c.target;
    listener.current.copy(L);
    ambT.current += dt;
    if (ambT.current > 0.25) {
      ambT.current = 0;
      const far = THREE.MathUtils.clamp(1 - (c.dist - 16) / 40, 0.12, 1) * (rd ? 0.3 : 1);
      const lv: Partial<Record<AmbKind, number>> = {};
      for (const r of rooms) {
        const d = Math.hypot(r.gx * CELL - L.x, r.gy * CELL - L.z);
        const v = THREE.MathUtils.clamp(1 - (d - 2) / 7, 0, 1);
        const k = kinds.get(r.id)!;
        lv[k] = Math.max(lv[k] ?? 0, v * v);
      }
      const dp = Math.hypot(PLAZA_CENTER[0] - 2.1 - L.x, PLAZA_CENTER[1] - 2.1 - L.z);
      lv.water = Math.max(lv.water ?? 0, Math.pow(THREE.MathUtils.clamp(1 - (dp - 1) / 5, 0, 1), 2) * 0.7);
      for (const k of AMB_KINDS) lv[k] = (lv[k] ?? 0) * far;
      sound.ambience(lv);
    }

    // arrival puff
    const pf = poof.current;
    if (pf && poofRef.current) {
      pf.t += dt;
      const m = poofRef.current;
      m.visible = pf.t < 0.7;
      m.position.set(pf.x, pf.y + 0.4, pf.z);
      m.scale.setScalar(0.4 + pf.t * 2.4);
      (m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - pf.t * 1.3);
      if (pf.t > 0.8) poof.current = null;
    }
  });

  /* ---------- clicks ---------- */
  const onSelect = useCallback(
    (id: string, point: THREE.Vector3 | null) => {
      sound.unlock();
      const c = cam.current;
      if (c.focus === id && point) {
        walkPlayerTo(point.x, point.z);
        sound.play("click", 0.35);
        return;
      }
      sound.play("whoosh", 0.35);
      focusRoom(id, { walk: true });
      props.onSelectRoom(id);
    },
    [focusRoom, walkPlayerTo, props],
  );

  const onGround = useCallback(
    (pt: THREE.Vector3) => {
      sound.unlock();
      sound.play("click", 0.3);
      walkPlayerTo(pt.x, pt.z);
      const c = cam.current;
      c.focus = null;
      c.wantDist = Math.min(c.wantDist, size.width < 720 ? 22 : 18);
      setMode("follow");
    },
    [walkPlayerTo, setMode, size.width],
  );

  const onMainframe = useCallback(
    (id: string) => {
      sound.unlock();
      goToMainframe(id);
      if (cam.current.focus !== id) focusRoom(id, { walk: false });
      props.onOpenProfile(id);
    },
    [goToMainframe, focusRoom, props],
  );

  return (
    <>
      <Sky />
      <fog attach="fog" args={[FOG, 60, 220]} />
      <hemisphereLight ref={hemi} args={["#FFF4F6", "#D9C8EE", 1.55]} />
      <DayCycle mode={props.timeMode} rain={props.rain} sun={sun} hemi={hemi} />
      <Stars />
      <Rain center={rainCenter} />
      <directionalLight
        ref={sun}
        color="#FFE3C2"
        intensity={2.1}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-near={1}
        shadow-camera-far={180}
      />
      <CloudSea />
      <SeaShadows walk={walk} />
      <DriftingClouds reduce={reduce} />
      <Birds reduce={reduce} center={[bounds.cx, bounds.cz]} />
      <Whale center={[bounds.cx, bounds.cz]} radius={bounds.r * 1.5 + 6} reduce={reduce} onSurface={onWhale} />
      <SunRays center={raysAt} radius={bounds.r} />
      <SkyEvents center={raysAt} />
      <Suspense fallback={null}>
        <Plaza onGround={onGround} />
        <Bridges walk={walk} />
        <OpenPlots walk={walk} onPick={props.onPlot} />
        {rooms.map((r) => (
          <RoomIsland
            key={r.id}
            room={r}
            hovered={props.hoverId === r.id}
            focused={props.focusId === r.id}
            dimmed={false}
            isNew={props.newIds.has(r.id)}
            near={props.nearId === r.id}
            onHover={props.onHover}
            onSelect={onSelect}
            onMainframe={onMainframe}
            showLabel={props.hoverId === r.id}
            open={props.open[r.id]}
            doors={edges.get(r.id)!.doors}
            entrances={edges.get(r.id)!.entrances}
            fall={edges.get(r.id)!.fall}
            build={!reduce ? props.builds?.[r.id] : undefined}
            rise={!reduce && Boolean(props.rising?.[r.id])}
          />
        ))}
        <group ref={playerObj}>
          <Avatar name={props.avatar} animRef={player.current.anim} speedRef={player.current.speed} />
          <PlayerRing />
          {props.carrying && (
            <group position={[0, 0.52, 0.27]}>
              <Parcel />
            </group>
          )}
          {props.playerName && (
            <Html position={[0, 1.35, 0]} center zIndexRange={[15, 0]} style={{ pointerEvents: "none" }}>
              <div className="name-tag you">{props.playerName}</div>
            </Html>
          )}
          {bubble && !props.firstPerson && (
            <Html key={bubble.key} position={[0, 1.72, 0]} center zIndexRange={[16, 0]} style={{ pointerEvents: "none" }}>
              <div className="bubble">{bubble.text}</div>
            </Html>
          )}
        </group>
        <Airship scale={shipScale} ship={ship} heading={shipHeading} />
        {props.agents && <AgentBots rooms={rooms} work={props.agents} reduce={reduce} />}
        {props.guideBird && !props.firstPerson && props.cinemaKey === 0 && <GuideBird follow={player.current.pos} reduce={reduce} />}
        {props.weather && <IslandWeathers rooms={rooms} weather={props.weather} />}
        {props.trails && <Constellations rooms={rooms} trails={props.trails} />}
        {props.quests && props.onQuest && <QuestParcels quests={props.quests} byId={byId} carryingId={props.carrying ?? null} onPick={props.onQuest} />}
        {props.lantern && lanternTargets.length > 0 && <LanternBird key={props.lantern.n} targets={lanternTargets} start={lanternStart} reduce={reduce} />}
        <group ref={balloonObj}>
          <Balloon scale={balloonScale} />
        </group>
        <LampGlow />
        <Fireflies spots={fireflySpots} reduce={reduce} />
        <Moments rooms={rooms} listener={listener} reduce={reduce} />
        <Seasons center={[bounds.cx, bounds.cz]} radius={bounds.r + 6} reduce={reduce} />
        <LaunchCountdowns rooms={rooms} />
        {props.life && (
          <>
            <OwnerLanterns rooms={rooms} owners={props.life.owners} />
            <MatchBridges rooms={rooms} bridges={props.life.bridges} focusId={props.focusId} hoverId={props.hoverId} />
            {props.onJar && <CommunityJar jar={props.life.jar} onOpen={props.onJar} />}
            {props.life.jar?.unlocked.includes("lanterns") && <SkyLanterns center={[bounds.cx, bounds.cz]} radius={bounds.r} reduce={reduce} />}
            {props.life.jar?.unlocked.includes("balloons") && <JarBalloons center={[bounds.cx, bounds.cz]} radius={bounds.r} />}
            {focusRoomObj && <QuoteBirds room={focusRoomObj} />}
            {focusRoomObj && swapPartnerObj && props.onSwap && props.cinemaKey === 0 && <SwapSign room={focusRoomObj} partner={swapPartnerObj} onGo={props.onSwap} />}
          </>
        )}
        {props.social && props.onSocialOpen && props.onSwap && (
          <SocialLayers rooms={rooms} social={props.social} focusId={props.focusId} hoverId={props.hoverId} onOpen={props.onSocialOpen} onGo={props.onSwap} />
        )}
        {props.social && <GhostTrail heightAt={groundAt} reduce={reduce} />}
        <Others others={props.others} walk={walk} onVisitor={props.onVisitor} friends={props.friends} />
        <Villagers count={props.npcCount} walk={walk} rooms={rooms} avoid={props.avatar} reduce={reduce} />
        <ReadySignal onReady={onReadyAll} />
      </Suspense>
      <Effects cinema={props.cinemaKey > 0} firstPerson={props.firstPerson} dofRef={dofRef} enabled={(size.width >= 720 && props.quality > 0) || props.cinemaKey > 0} full={props.quality === 2} overview={viewMode === "overview"} distRef={distRef} />
      <mesh ref={poofRef} visible={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#FFFFFF" transparent depthWrite={false} />
      </mesh>
    </>
  );
}

/**
 * Lens and film: soft bloom on lit screens and lamps, a vignette, and during the onboarding film
 * a shallow depth of field that follows each shot's subject, plus a little grain.
 * Phones skip it outside the film to keep the frame rate up.
 */
function Effects({ cinema, firstPerson, enabled, full, dofRef, overview, distRef }: { cinema: boolean; firstPerson: boolean; enabled: boolean; full: boolean; dofRef: React.RefObject<DepthOfFieldEffect | null>; overview: boolean; distRef: React.RefObject<number> }) {
  if (!enabled) return null;
  return (
    <EffectComposer multisampling={full ? 4 : 2}>
      {/* soft contact shadows in corners and under furniture */}
      {full ? <N8AO aoRadius={1.1} distanceFalloff={0.6} intensity={2.2} color="#4B3566" quality="medium" halfRes depthAwareUpsampling /> : <></>}
      <Paint distRef={distRef} ink={firstPerson ? 0.45 : 0.72} />
      {cinema ? <DepthOfField ref={dofRef as React.Ref<DepthOfFieldEffect>} target={[0, 0, 0]} worldFocusRange={7} bokehScale={3.2} /> : <></>}
      <Bloom intensity={cinema ? 0.55 : 0.32} luminanceThreshold={0.82} luminanceSmoothing={0.2} mipmapBlur />
      <Vignette offset={cinema ? 0.22 : 0.32} darkness={cinema ? 0.62 : firstPerson ? 0.5 : 0.36} />
      {cinema ? <Noise opacity={0.045} premultiply /> : <></>}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      {/* over the whole map, the top and bottom soften: the archipelago reads as a miniature. Last, after tone mapping, or the split pass washes the image out */}
      {full && overview && !cinema ? <TiltShift2 blur={0.14} taper={0.55} start={[0, 0.46]} end={[1, 0.46]} samples={10} /> : <></>}
    </EffectComposer>
  );
}

/** mounts only once everything in the same Suspense boundary has loaded */
function ReadySignal({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    const t = setTimeout(onReady, 120);
    return () => clearTimeout(t);
  }, [onReady]);
  return null;
}

function PlayerRing() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => ref.current && (ref.current.rotation.z = clock.elapsedTime * 0.8));
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position-y={0.03}>
      <ringGeometry args={[0.36, 0.44, 6]} />
      <meshBasicMaterial color="#FFFFFF" transparent opacity={0.85} depthWrite={false} />
    </mesh>
  );
}

/* ---------- other visitors, from the presence heartbeat ---------- */

function Others({ others, walk, onVisitor, friends }: { others: Other[]; walk: Walkable; onVisitor?: (id: string) => void; friends?: string[] }) {
  return (
    <>
      {others.map((o) => (
        <OtherVisitor key={o.id} o={o} walk={walk} onVisitor={onVisitor} friend={Boolean(friends?.includes(o.id))} />
      ))}
    </>
  );
}

function OtherVisitor({ o, walk, onVisitor, friend }: { o: Other; walk: Walkable; onVisitor?: (id: string) => void; friend?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const anim = useRef<Anim>("idle");
  const pos = useRef(new THREE.Vector3(o.x, walk.heightAt(o.x, o.z) ?? 0, o.z));
  const heading = useRef(0);
  const emoting = useRef<{ anim: Anim; until: number } | null>(null);
  const [bubble, setBubble] = useState<{ text: string; key: number } | null>(null);
  useEffect(
    () =>
      fx.on((e) => {
        if (e.type === "say" && e.actor === o.id) {
          setBubble({ text: e.text.length > 60 ? `${e.text.slice(0, 58)}…` : e.text, key: Date.now() });
          setTimeout(() => setBubble(null), 5000);
          return;
        }
        if (e.type !== "emote" || e.actor !== o.id) return;
        emoting.current = { anim: EMOTE_ANIM[e.emote], until: e.emote === "sit" ? Infinity : performance.now() + 1500 };
        const text = EMOTES.find((x) => x.id === e.emote)?.bubble;
        if (text) {
          setBubble({ text, key: Date.now() });
          setTimeout(() => setBubble(null), 2400);
        }
      }),
    [o.id],
  );
  useFrame((_, dt) => {
    const p = pos.current;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 25) p.set(o.x, p.y, o.z);
    else if (d > 0.08) {
      const s = Math.min(d, 2.6 * dt);
      p.x += (dx / d) * s;
      p.z += (dz / d) * s;
      heading.current = Math.atan2(dx, dz);
      anim.current = "walk";
      emoting.current = null;
    } else if (emoting.current && performance.now() < emoting.current.until) anim.current = emoting.current.anim;
    else anim.current = "idle";
    const h = walk.heightAt(p.x, p.z);
    if (h !== null) p.y += (h - p.y) * damp(10, dt);
    if (ref.current) {
      ref.current.position.copy(p);
      ref.current.rotation.y = heading.current;
    }
  });
  return (
    <group
      ref={ref}
      onClick={
        onVisitor
          ? (e) => {
              e.stopPropagation();
              onVisitor(o.id);
            }
          : undefined
      }
      onPointerOver={onVisitor ? () => (document.body.style.cursor = "pointer") : undefined}
      onPointerOut={onVisitor ? () => (document.body.style.cursor = "") : undefined}
    >
      <Avatar name={safeAvatar(o.avatar)} animRef={anim} />
      {/* an easy target to tap, a little bigger than the character */}
      {onVisitor && (
        <mesh position={[0, 0.6, 0]}>
          <capsuleGeometry args={[0.38, 0.7, 4, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      <Html position={[0, 1.3, 0]} center zIndexRange={[14, 0]} style={{ pointerEvents: onVisitor ? "auto" : "none" }}>
        {onVisitor ? (
          <button className={`name-tag name-tap${friend ? " friend" : ""}`} onClick={() => onVisitor(o.id)} aria-label={`${o.name ?? "Visitor"}${friend ? ", your friend" : ""}: see their tribe, trade cards, or say hello`}>
            {o.name ?? "Visitor"}
          </button>
        ) : (
          <div className="name-tag">{o.name ?? "Visitor"}</div>
        )}
      </Html>
      {bubble && (
        <Html key={bubble.key} position={[0, 1.68, 0]} center zIndexRange={[14, 0]} style={{ pointerEvents: "none" }}>
          <div className="bubble">{bubble.text}</div>
        </Html>
      )}
    </group>
  );
}

/* ---------- villagers: ambient walkers who stroll between rooms ---------- */

const NPC_SKINS = ["chef-m", "street-f", "builder-m", "suit-f", "sporty-m", "doctor-f", "classy-f", "casual-m"];

function Villagers({ count, walk, rooms, avoid, reduce }: { count: number; walk: Walkable; rooms: PublicRoom[]; avoid: string; reduce: boolean }) {
  const skins = useMemo(() => NPC_SKINS.filter((s) => s !== avoid).slice(0, Math.max(0, count)), [count, avoid]);
  const spots = useMemo(() => spotsFor(rooms, walk), [rooms, walk]);
  return (
    <>
      {skins.map((s, i) => (
        <Villager key={s} skin={s} seed={i} walk={walk} spots={spots} reduce={reduce} />
      ))}
    </>
  );
}

type Task = { kind: Activity | "chat" | "wait" | "stroll"; spot?: Spot; partner?: number; t: number; dur: number; arrived: boolean; did: number };
type Life = { v: Walker; task: Task | null };
/** every villager, so a chat partner can be told to turn round */
const crowd = new Map<number, Life>();
/** seats and shelves in use, so two villagers never share a sofa cushion */
const taken = new Set<Spot>();

const angTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function Villager({ skin, seed, walk, spots, reduce }: { skin: string; seed: number; walk: Walkable; spots: Spot[]; reduce: boolean }) {
  const r = useMemo(() => rng(seed * 977 + 13), [seed]);
  const ref = useRef<THREE.Group>(null);
  const box = useRef<THREE.Mesh>(null);
  const w = useRef<Walker>(null!);
  const life = useRef<Life>(null!);
  if (!w.current) {
    const a = r() * Math.PI * 2;
    w.current = {
      pos: new THREE.Vector3(PLAZA_CENTER[0] + Math.cos(a) * 3.6, 0, PLAZA_CENTER[1] + Math.sin(a) * 3.6),
      heading: a,
      path: [],
      anim: { current: "idle" },
      speed: { current: 1 },
      wait: 1 + r() * 4,
      stuck: 0,
    };
  }
  if (!life.current) life.current = { v: w.current, task: null };
  useEffect(() => {
    crowd.set(seed, life.current);
    return () => {
      crowd.delete(seed);
      if (life.current.task?.spot) taken.delete(life.current.task.spot);
      if (meet.waiting?.id === seed) meet.waiting = null;
    };
  }, [seed]);

  useFrame(({ clock }, rawDt) => {
    if (reduce) return;
    const dt = Math.min(rawDt, 0.05);
    const now = clock.elapsedTime;
    const v = w.current;
    const L = life.current;

    const end = (rest = 1 + r() * 3) => {
      if (L.task?.spot) taken.delete(L.task.spot);
      if (meet.waiting?.id === seed) meet.waiting = null;
      L.task = null;
      v.wait = rest;
      if (v.anim.current !== "walk" && v.anim.current !== "carry") v.anim.current = "idle";
    };
    const go = (to: [number, number], task: Task) => {
      v.path = walk.path([v.pos.x, v.pos.z], to);
      L.task = task;
      if (task.spot) taken.add(task.spot);
      v.onArrive = () => {
        if (L.task) {
          L.task.arrived = true;
          L.task.t = 0;
        }
      };
      // already there, or no way to get there
      if (!v.path.length) {
        if (Math.hypot(to[0] - v.pos.x, to[1] - v.pos.z) < 0.6) task.arrived = true;
        else end(1);
      }
    };
    const pick = (ok: (s: Spot) => boolean) => {
      const free = spots.filter((s) => ok(s) && !taken.has(s));
      return free.length ? free[Math.floor(r() * free.length)] : null;
    };

    if (!L.task && !v.path.length) {
      v.wait -= dt;
      if (v.wait <= 0) {
        const roll = r();
        const plazaPoint = (): [number, number] => {
          const a = r() * Math.PI * 2;
          return [PLAZA_CENTER[0] + Math.cos(a) * (2.6 + r() * 1.3), PLAZA_CENTER[1] + Math.sin(a) * (2.6 + r() * 1.3)];
        };
        const fresh = (kind: Task["kind"], dur: number, spot?: Spot, partner?: number): Task => ({ kind, dur, spot, partner, t: 0, arrived: false, did: 0 });
        if (v.carry) {
          const s = pick((s) => s.activity === "drop");
          if (s) go(s.stand, fresh("drop", 2.2, s));
          else v.carry = false;
        } else if (roll < 0.2) {
          // meet someone on the plaza for a chat
          const m = meet.waiting;
          if (m && m.id !== seed && now < m.until && crowd.has(m.id)) {
            meet.waiting = null;
            const host = crowd.get(m.id)!;
            if (host.task?.kind === "wait") host.task.partner = seed;
            const a = r() * Math.PI * 2;
            go([m.at[0] + Math.cos(a) * 0.95, m.at[1] + Math.sin(a) * 0.95], fresh("chat", 8 + r() * 4, undefined, m.id));
          } else {
            const at = plazaPoint();
            meet.waiting = { id: seed, at, until: now + 16 };
            go(at, fresh("wait", 16));
          }
        } else if (roll < 0.3) {
          go(plazaPoint(), fresh("stroll", 2 + r() * 3));
        } else {
          const s = pick((s) => s.activity !== "drop");
          if (s) go(s.stand, fresh(s.activity, s.activity === "sit" ? 9 + r() * 8 : s.activity === "pickup" ? 2 : 5 + r() * 5, s));
          else v.wait = 2;
        }
      }
    }

    const T = L.task;
    if (T?.arrived) {
      T.t += dt;
      // turn to face the thing (or the friend) we came for
      let face = T.spot?.face;
      if (T.kind === "chat" || (T.kind === "wait" && T.partner !== undefined)) {
        const p = crowd.get(T.partner!)?.v.pos;
        if (p) face = Math.atan2(p.x - v.pos.x, p.z - v.pos.z);
      }
      if (face !== undefined) v.heading += angTo(v.heading, face) * damp(6, dt);
      const once = (at: number, anim: Anim, back = 1.6) => {
        if (T.did === 0 && T.t >= at) {
          T.did = 1;
          v.anim.current = anim;
        }
        if (T.did === 1 && T.t >= at + back) {
          T.did = 2;
          v.anim.current = "idle";
        }
      };
      switch (T.kind) {
        case "sit":
          if (T.t < 0.1) v.anim.current = "sit";
          v.pos.x += (T.spot!.seat![0] - v.pos.x) * damp(5, dt);
          v.pos.z += (T.spot!.seat![1] - v.pos.z) * damp(5, dt);
          if (T.t > T.dur) {
            v.anim.current = "idle";
            const stand = T.spot!.stand;
            end();
            v.path = [stand];
          }
          break;
        case "browse":
        case "tend":
          once(0.8 + (seed % 3) * 0.5, "interact-right");
          if (T.t > T.dur) end();
          break;
        case "read":
          once(T.dur - 1.6, "emote-yes", 1.4);
          if (T.t > T.dur) end();
          break;
        case "pickup":
          once(0.2, "interact-right", 1.2);
          if (T.t > 1.1) v.carry = true;
          if (T.t > T.dur) end(0.2);
          break;
        case "drop":
          once(0.2, "interact-right", 1.2);
          if (T.t > 0.8) v.carry = false;
          if (T.t > T.dur) end();
          break;
        case "chat": {
          // tell the friend to turn round and talk back
          const friend = crowd.get(T.partner!);
          if (friend?.task && friend.task.kind === "wait") {
            friend.task.kind = "chat";
            friend.task.partner = seed;
            friend.task.dur = T.dur + 0.5;
            friend.task.t = 0;
          }
          once(1.5 + (seed % 2) * 2.5, "emote-yes", 1.4);
          if (T.t > T.dur) end(2);
          break;
        }
        case "wait":
          // give up if nobody came; once someone is on the way, wait for them (but not forever)
          if ((T.t > T.dur && T.partner === undefined) || T.t > T.dur + 20) end(1);
          break;
        case "stroll":
          if (T.t > T.dur) end();
          break;
      }
    }

    stepWalker(v, walk, dt * 0.62, false, null);
    if (ref.current) {
      ref.current.position.copy(v.pos);
      ref.current.rotation.y = v.heading;
    }
    if (box.current) box.current.visible = Boolean(v.carry);
  });
  return (
    <group ref={ref}>
      <Avatar name={skin} animRef={w.current.anim} speedRef={w.current.speed} />
      {/* the parcel being carried between shops */}
      <mesh ref={box} position={[0, 0.5, 0.26]} visible={false} castShadow>
        <boxGeometry args={[0.3, 0.24, 0.26]} />
        <meshStandardMaterial color="#D39A62" roughness={0.85} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Quality steps down on its own if the frame rate sags, and back up when there is headroom:
 * 2 = every effect at full sharpness, 1 = no ambient occlusion or tilt-shift and a little softer,
 * 0 = no screen effects at all. What a device settles on is kept for the visit.
 */
type Quality = 0 | 1 | 2;

function startQuality(): Quality {
  if (typeof window === "undefined") return 2;
  const saved = Number(sessionStorage.getItem("vt_quality"));
  if (saved === 0 || saved === 1 || saved === 2) return saved;
  return window.innerWidth < 720 ? 1 : 2;
}

// a hidden, unfocused or throttled tab drops frames on purpose: that is not a slow device.
// A throttled page still reports itself visible, so also look for long gaps between frames.
const frames = { worst: 0, at: 0 };
function FrameWatch() {
  useFrame((_, dt) => {
    const now = performance.now();
    if (now - frames.at > 3000) frames.worst = 0;
    if (dt > frames.worst) {
      frames.worst = dt;
      frames.at = now;
    }
  });
  return null;
}
const watching = () => typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus() && frames.worst < 0.25;

export default function Scene(props: Props) {
  const [quality, setQuality] = useState<Quality>(startQuality);
  useEffect(() => sessionStorage.setItem("vt_quality", String(quality)), [quality]);
  const dpr = useMemo(() => {
    if (typeof window === "undefined") return 1;
    const device = window.devicePixelRatio || 1;
    const phone = window.innerWidth < 720;
    return quality === 2 ? Math.min(phone ? 1.5 : 2, device) : quality === 1 ? Math.min(1.5, device) : 1;
  }, [quality]);
  return (
    <Canvas
      className="world-canvas"
      shadows="percentage"
      dpr={dpr}
      gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
      camera={{ fov: FOV, near: 0.5, far: 1200, position: [60, 50, 60] }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
      onPointerMissed={() => props.onHover(null)}
    >
      <PerformanceMonitor
        bounds={(refresh) => (refresh > 90 ? [50, 85] : [38, 56])}
        flipflops={4}
        onDecline={() => watching() && setQuality((q) => (q > 0 ? ((q - 1) as Quality) : q))}
        onIncline={() => watching() && setQuality((q) => (q < 2 ? ((q + 1) as Quality) : q))}
        onFallback={() => setQuality((q) => (q > 1 ? 1 : q))}
      >
        <FrameWatch />
        <World {...props} quality={quality} />
      </PerformanceMonitor>
    </Canvas>
  );
}
