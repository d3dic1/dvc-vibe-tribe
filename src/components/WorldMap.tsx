"use client";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useProgress } from "@react-three/drei";
import type { PublicRoom } from "@/lib/rooms";
import { matchNeed } from "@/lib/match";
import { weatherLine, type IslandWeather } from "@/lib/weather";
import type { WorldQuest } from "./world/Courier";
import { FieldGuide, useFieldGuide, type StepId } from "./FieldGuide";
import { atmo } from "./world/fx";
import { ProfilePanel } from "./ProfilePanel";
import { SearchPalette } from "./SearchPalette";
import type { SceneApi, Other, CamMode } from "./world/Scene";
import type { Caption } from "./world/cinematic";
import { AVATARS, CELL, DEFAULT_AVATAR, HALF, safeAvatar, towerTiles as tiles, towerHeight } from "./world/layout";
import { IslandChat, chatBus, type ChatLine, type SocialState } from "./SocialLife";
import { meetupLive } from "./world/SocialLayers";
import { sound } from "./world/audio";
import { fx, TIME_MODES, type Emote, type TimeMode, type WeatherMode } from "./world/fx";
import { openStatus, openLabel, type OpenStatus } from "@/lib/hours";
import { TradeOffer, VisitorTribe, type TradeView } from "./TradeUI";
import { refreshCards } from "./TradingCard";
import { loadReminders, saveReminders } from "./IslandLife";
import { swapPartners } from "@/lib/swap";
import type { BridgeView } from "@/lib/alive";
import { BellCall, JarDialog, CoinsBurst, type JarState } from "./CommunityJar";
import { Passport, StampFlash, NoteComposer, EmoteTray, PhotoMode, loadVisits, saveVisits, type Visits } from "./WorldExtras";
import { Landing, type Boarding } from "./Landing";
import { landing, type LandingStop } from "./world/landing";
import type { AgentWork } from "./world/AgentBots";
import { useRouter } from "next/navigation";

const Scene = dynamic(() => import("./world/Scene"), { ssr: false });

export type Viewer = { username: string; displayName: string | null; isAdmin: boolean; isMember: boolean; /** their own island, if it's on the map */ roomId?: string | null } | null;

type Props = {
  rooms: PublicRoom[];
  trails: { a: string; b: string; count: number }[];
  viewer: Viewer;
  myVotes: Record<string, number>;
  initialSlug?: string | null;
  /** live: the owner is watching, so new drafts from their agent build in as they arrive */
  preview?: { roomId: string; banner: string; versionId?: string; live?: boolean } | null;
};

export const towerTiles = tiles;
export const towerLift = towerHeight;

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function visitorId() {
  let id = localStorage.getItem("vt_visitor");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("vt_visitor", id);
  }
  return id;
}

function useSound() {
  useSyncExternalStore(
    (cb) => sound.subscribe(cb),
    () => sound.snapshot(),
    () => 0,
  );
  return { muted: sound.muted, music: sound.musicVolume, sfx: sound.sfxVolume };
}

export default function WorldMap({ rooms: initialRooms, trails, viewer, myVotes: initialVotes, initialSlug, preview }: Props) {
  const [rooms, setRooms] = useState(initialRooms);
  // the owner's draft builds itself in when the preview opens, and again for every new draft
  const [builds, setBuilds] = useState<Record<string, number>>(preview ? { [preview.roomId]: 1 } : {});
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const bumpBuild = useCallback((id: string) => setBuilds((b) => ({ ...b, [id]: (b[id] ?? 0) + 1 })), []);
  // islands approved while you watch rise out of the clouds
  const [rising, setRising] = useState<Record<string, boolean>>({});
  const [ceremony, setCeremony] = useState<{ id: string; kind: "raise" | "rebuild"; key: number } | null>(null);
  // the real weather where owners are, the routes people walk, and the asks waiting to be carried
  const [weatherMap, setWeatherMap] = useState<Record<string, IslandWeather>>({});
  const [trailList, setTrailList] = useState(trails);
  const [quests, setQuests] = useState<WorldQuest[]>([]);
  const [carrying, setCarrying] = useState<WorldQuest | null>(null);
  const [standingIn, setStandingIn] = useState<string | null>(null);
  const [delivering, setDelivering] = useState(false);
  const [liveNote, setLiveNote] = useState<string | null>(null);
  // the lantern bird: a need, and the islands it found for it, best first
  const [lantern, setLantern] = useState<{ need: string; ids: string[]; n: number } | null>(null);
  const [votes, setVotes] = useState(initialVotes);
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [profile, setProfile] = useState<string | null>(initialSlug ?? null);
  const [postcard, setPostcard] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  /** card trading: whose tribe is open, and an offer waiting for an answer */
  const [tribeOf, setTribeOf] = useState<string | null>(null);
  const [offer, setOffer] = useState<TradeView | null>(null);
  /** owners online right now (their lanterns are lit), and a visitor ringing your bell */
  const [owners, setOwners] = useState<string[]>([]);
  const [bell, setBell] = useState<{ to: string; name: string | null; key: number } | null>(null);
  const [bridgeList, setBridgeList] = useState<BridgeView[]>([]);
  const [jar, setJar] = useState<JarState | null>(null);
  const [jarOpen, setJarOpen] = useState(false);
  const [coinsBurst, setCoinsBurst] = useState<{ amount: number; key: number } | null>(null);
  /** meetups, polls, stalls, moods, crews, the island of the week; who you follow, your friends, unread mail */
  const [social, setSocial] = useState<SocialState | null>(null);
  /** a public collection being toured (/?c=slug) */
  const [tourList, setTourList] = useState<{ title: string; ids: string[] } | null>(null);
  const [online, setOnline] = useState<number | null>(null);
  const [others, setOthers] = useState<Other[]>([]);
  const [tour, setTour] = useState<{ i: number } | null>(null);
  const [mode, setMode] = useState<CamMode>("overview");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [firstVisit, setFirstVisit] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [touch, setTouch] = useState(false);
  const [reduce, setReduce] = useState(false);
  const snd = useSound();
  const muted = mounted && snd.muted;
  const [cinemaKey, setCinemaKey] = useState(0);
  const [shot, setShot] = useState<{ i: number; total: number; dur: number; caption: Caption } | null>(null);
  const [firstPerson, setFirstPerson] = useState(false);
  const [settings, setSettings] = useState(false);
  const [timeMode, setTimeMode] = useState<TimeMode>("live");
  const [weather, setWeather] = useState<WeatherMode>("live");
  const [quiet, setQuiet] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [visits, setVisits] = useState<Visits>({});
  const [stampFlash, setStampFlash] = useState<{ id: string; date: string; key: number } | null>(null);
  const [passport, setPassport] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [demo, setDemo] = useState(false);
  // the landing page: on until the visitor climbs aboard; boarded while the airship sets down
  const [landingOn, setLandingOn] = useState(false);
  const [boarded, setBoarded] = useState(false);
  const decided = useRef(false);
  // owners' AI agents working right now, by island
  const [agents, setAgents] = useState<Record<string, AgentWork>>({});
  const guide = useFieldGuide(!preview && !demo);
  const cinema = cinemaKey > 0;
  const api = useRef<SceneApi>(null);
  const cinemaRef = useRef(false);
  cinemaRef.current = cinemaKey > 0;
  const lastRoom = useRef<string | null>(null);
  const { progress } = useProgress();
  const [loaded, setLoaded] = useState(false);

  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const bySlug = useMemo(() => new Map(rooms.map((r) => [r.slug, r])), [rooms]);
  const firstBatch = useMemo(() => Math.min(...rooms.map((r) => (r.approvedAt ? Date.parse(r.approvedAt) : Infinity))), [rooms]);
  const newIds = useMemo(
    () => new Set(rooms.filter((r) => r.approvedAt && Date.parse(r.approvedAt) > firstBatch + 3600_000 && Date.now() - Date.parse(r.approvedAt) < 7 * 864e5).map((r) => r.id)),
    [rooms, firstBatch],
  );
  const startRoomId = useMemo(() => (initialSlug ? (bySlug.get(initialSlug)?.id ?? null) : (preview?.roomId ?? null)), [initialSlug, bySlug, preview]);
  const start = useMemo(() => ({ roomId: startRoomId }), [startRoomId]);

  useEffect(() => {
    setMounted(true);
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    setReduce(reduceMotion());
    const a = localStorage.getItem("vt_avatar");
    setAvatar(safeAvatar(a));
    setName(localStorage.getItem("vt_name") || viewer?.displayName || viewer?.username || null);
    // /?demo: a judge link that skips the intro and shows the world at its best
    const isDemo = !preview && !initialSlug && new URLSearchParams(window.location.search).has("demo");
    setDemo(isDemo);
    // first visit: the landing page flies a newcomer in by airship; a signed-in member who never
    // saw the intro picks a character and watches the film. /?landing shows the landing any time.
    const wantsLanding = new URLSearchParams(window.location.search).has("landing");
    const listSlug = new URLSearchParams(window.location.search).get("c");
    if (listSlug && !preview)
      fetch(`/api/collections?slug=${encodeURIComponent(listSlug)}`)
        .then((r) => r.json())
        .then((j) => {
          const ids = (j.collection?.roomIds ?? []).filter((id: string) => rooms.some((r) => r.id === id));
          if (!ids.length) return;
          setTourList({ title: j.collection.title, ids });
          setTimeout(() => setTour({ i: 0 }), 1200);
        })
        .catch(() => {});
    if (!decided.current && !preview && !initialSlug && !listSlug && (wantsLanding || (!isDemo && !viewer && !localStorage.getItem("vt_intro_done")))) {
      setLandingOn(true);
    } else if (!decided.current && !isDemo && !localStorage.getItem("vt_intro_done") && !preview && !initialSlug && !listSlug) {
      setPicking(true);
      setFirstVisit(true);
    }
    decided.current = true;
    // a profile link starts you standing on that island
    if (startRoomId) (setFocus(startRoomId), setStandingIn(startRoomId));
    const tm = localStorage.getItem("vt_time") as TimeMode | null;
    const wm = localStorage.getItem("vt_weather") as WeatherMode | null;
    if (isDemo) {
      // night and clear for this visit only; the visitor's own sky settings are left alone
      setTimeMode("night");
      setWeather("clear");
    } else {
      if (tm && TIME_MODES.some((t) => t.id === tm)) setTimeMode(tm);
      if (wm === "clear" || wm === "rain" || wm === "live") setWeather(wm);
    }
    setVisits(loadVisits());
    // dev only: fire world moments from the console while testing
    if (process.env.NODE_ENV !== "production") (window as unknown as { __fx: typeof fx }).__fx = fx;
  }, [viewer, preview, initialSlug, startRoomId]);

  // the live sky needs to know the time; a quiet hour brings rain for part of each half hour
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  // opening hours, rechecked with the clock
  const hours = useMemo(() => {
    const m = new Map<string, OpenStatus>();
    for (const r of rooms) {
      const st = openStatus(r.profile.hours, clock);
      if (st) m.set(r.id, st);
    }
    return m;
  }, [rooms, clock]);
  const openMap = useMemo(() => Object.fromEntries([...hours].map(([id, st]) => [id, st.open])), [hours]);
  const rain = weather === "rain" ? 1 : weather === "clear" ? 0 : quiet && clock.getMinutes() % 30 < 10 ? 0.75 : 0;
  const setSky = (t: TimeMode) => {
    setTimeMode(t);
    localStorage.setItem("vt_time", t);
    fx.emit({ type: "did", what: "sky" });
    sound.play("select", 0.4);
  };
  const setWeatherMode = (w: WeatherMode) => {
    setWeather(w);
    localStorage.setItem("vt_weather", w);
    fx.emit({ type: "did", what: "sky" });
    sound.play("select", 0.4);
  };

  useEffect(() => {
    if (!stampFlash) return;
    const t = setTimeout(() => setStampFlash(null), 2800);
    return () => clearTimeout(t);
  }, [stampFlash]);

  const onReady = useCallback(() => setLoaded(true), []);
  // never leave the veil up if a model fails to load
  useEffect(() => {
    const t = setTimeout(() => setLoaded(true), 15000);
    return () => clearTimeout(t);
  }, []);

  /* ---------- watching the agent build ---------- */
  useEffect(() => {
    if (!preview?.live) return;
    let current = preview.versionId;
    let stop = false;
    const tick = async () => {
      if (document.hidden) return;
      const r = await fetch("/api/studio/status").catch(() => null);
      if (!r?.ok || stop) return;
      const j = (await r.json()) as { versions: { id: string; roomId: string; spec: PublicRoom["spec"]; profile: PublicRoom["profile"]; hasImage: boolean }[] };
      const v = j.versions?.[0];
      if (!v || v.id === current || v.roomId !== preview.roomId) return;
      current = v.id;
      const before = roomsRef.current.find((x) => x.id === v.roomId);
      setRooms((rs) => rs.map((x) => (x.id === v.roomId ? { ...x, versionId: v.id, spec: v.spec ?? x.spec, profile: v.profile, hasImage: v.hasImage } : x)));
      setBuilds((b) => ({ ...b, [v.roomId]: (b[v.roomId] ?? 0) + 1 }));
      sound.play("grow", 0.5);
      window.history.replaceState({}, "", `/preview/${v.id}`);
      // narrate the build, one step at a time, as the island assembles itself
      const steps = buildSteps(before ?? null, v.spec ?? null, v.profile, v.hasImage);
      steps.forEach((line, i) => setTimeout(() => !stop && setLiveNote(line), i * 1300));
      setTimeout(() => !stop && setLiveNote(null), steps.length * 1300 + 2500);
    };
    const t = setInterval(tick, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [preview]);

  /* ---------- islands approved while you watch ---------- */
  const liveRoom = useCallback(
    async (id: string, kind: "raise" | "rebuild") => {
      const r = await fetch(`/api/rooms/public?id=${encodeURIComponent(id)}`).catch(() => null);
      if (!r?.ok) return;
      const { room } = (await r.json()) as { room: PublicRoom };
      const isNew = !roomsRef.current.some((x) => x.id === room.id);
      setRooms((rs) => (rs.some((x) => x.id === room.id) ? rs.map((x) => (x.id === room.id ? room : x)) : [...rs, room]));
      const raise = kind === "raise" || isNew;
      if (raise) setRising((m) => ({ ...m, [room.id]: true }));
      bumpBuild(room.id);
      setCeremony({ id: room.id, kind: raise ? "raise" : "rebuild", key: Date.now() });
      sound.play(raise ? "grow" : "chime", 0.5);
      if (raise && !reduce) {
        // fireworks once it has risen and built itself
        setTimeout(() => fx.emit({ type: "firework", roomId: room.id }), 5200);
        setTimeout(() => fx.emit({ type: "firework", roomId: room.id }), 6100);
        setTimeout(() => fx.emit({ type: "petals", roomId: room.id }), 5600);
      }
    },
    [bumpBuild, reduce],
  );
  const liveRoomRef = useRef(liveRoom);
  liveRoomRef.current = liveRoom;
  useEffect(() => {
    if (!ceremony) return;
    const t = setTimeout(() => setCeremony(null), 14000);
    return () => clearTimeout(t);
  }, [ceremony]);
  // dev only: replay a raising ceremony for an island already on the map
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as { __ceremony: (id: string) => void }).__ceremony = (id: string) => {
      setRooms((rs) => rs.filter((x) => x.id !== id));
      setTimeout(() => liveRoomRef.current(id, "raise"), 300);
    };
  }, []);

  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch("/api/weather")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => !stop && j?.weather && setWeatherMap(j.weather))
        .catch(() => {});
    load();
    const t = setInterval(load, 15 * 60_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  const loadQuests = useCallback(() => {
    if (preview) return;
    fetch("/api/quests")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.quests && setQuests(j.quests))
      .catch(() => {});
  }, [preview]);
  const loadQuestsRef = useRef(loadQuests);
  loadQuestsRef.current = loadQuests;
  useEffect(() => {
    loadQuests();
    const t = setInterval(loadQuests, 60_000);
    return () => clearInterval(t);
  }, [loadQuests]);

  /* ---------- courier quests ---------- */
  const pickUp = useCallback((q: WorldQuest) => {
    setCarrying(q);
    sound.play("toss", 0.6);
    fx.emit({ type: "did", what: "pickup" });
  }, []);
  const putBack = useCallback(() => {
    setCarrying(null);
    sound.play("cloth", 0.5);
  }, []);
  const deliver = useCallback(
    async (toRoomId: string) => {
      if (!carrying || delivering) return;
      setDelivering(true);
      const res = await fetch("/api/quests/deliver", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ questId: carrying.id, toRoomId, name: name ?? "A visitor", visitor: visitorId() }),
      }).catch(() => null);
      setDelivering(false);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) {
        setToast(j.error ?? "That did not go through. Try again.");
        sound.play("error", 0.4);
        return;
      }
      // the introduction flies back to the owner who asked, as a paper plane
      const p = api.current?.player();
      fx.emit({ type: "plane", roomId: carrying.roomId, from: p ? [p.x, p.z] : null, mine: true });
      fx.emit({ type: "petals", roomId: toRoomId });
      fx.emit({ type: "did", what: "deliver" });
      sound.play("arrive", 0.5);
      setToast(`Delivered. ${j.from} and ${j.to} both have an introduction in their guestbook.`);
      const n = Number(localStorage.getItem("vt_deliveries") ?? 0) + 1;
      localStorage.setItem("vt_deliveries", String(n));
      setCarrying(null);
      loadQuests();
    },
    [carrying, delivering, name, loadQuests],
  );

  /* ---------- the field guide ---------- */
  const guideStartRef = useRef(() => {});
  guideStartRef.current = () => {
    if (guide.state && !guide.state.started) guide.start();
  };
  // returning visitors who never met Wick: once they have landed
  useEffect(() => {
    if (!loaded || !guide.state || guide.state.started || picking || firstVisit || preview || demo || landingOn || boarded) return;
    const t = setTimeout(() => guideStartRef.current(), 11000);
    return () => clearTimeout(t);
  }, [loaded, guide.state, picking, firstVisit, preview, demo, landingOn, boarded]);
  useEffect(() => void (passport && fx.emit({ type: "did", what: "passport" })), [passport]);
  useEffect(() => void (photo && fx.emit({ type: "did", what: "photo" })), [photo]);
  useEffect(() => void (firstPerson && fx.emit({ type: "did", what: "firstperson" })), [firstPerson]);
  // first-time explanations, as things happen
  const guideSay = guide.say;
  useEffect(() => {
    const t = setInterval(() => {
      if (cinemaRef.current) return;
      if (atmo.night > 0.7) guideSay("night");
      else if (atmo.rain > 0.5) guideSay("rain");
    }, 3000);
    return () => clearInterval(t);
  }, [guideSay]);
  useEffect(() => {
    if (!focus || cinema) return;
    if (weatherMap[focus]) guideSay("weather");
    else if (hours.get(focus)) guideSay("hours");
  }, [focus, weatherMap, hours, cinema, guideSay]);
  useEffect(() => {
    if (ceremony?.kind === "raise") guideSay("raise");
  }, [ceremony, guideSay]);
  // a real agent at work somewhere on the map (not the landing's replay)
  useEffect(() => {
    if (!landingOn && Object.values(agents).some((a) => a.who !== "An agent" && Date.now() - a.at < 60_000)) guideSay("agent");
  }, [agents, landingOn, guideSay]);
  // builders who finished pack up; forget them a little after
  useEffect(() => {
    const t = setInterval(() => setAgents((m) => {
      const keep = Object.entries(m).filter(([, a]) => Date.now() - a.at < 90_000);
      return keep.length === Object.keys(m).length ? m : Object.fromEntries(keep);
    }), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!loaded || cinema) return;
    if (!rooms.some((r) => r.beacon)) return;
    const t = setTimeout(() => guideSay("beacon"), 40000);
    return () => clearTimeout(t);
  }, [loaded, cinema, rooms, guideSay]);

  /* ---------- the landing page: a tour by airship, then boarding ---------- */
  const router = useRouter();
  // out at sea, three islands (the most raised first), then the plaza
  const landingStops = useMemo((): LandingStop[] | null => {
    if (!landingOn) return null;
    const picks = [...rooms].sort((a, b) => b.net - a.net || a.gy - b.gy).slice(0, 3);
    return [{ kind: "sea" }, ...picks.map((r): LandingStop => ({ kind: "room", roomId: r.id })), { kind: "plaza" }];
    // the route is fixed once the tour starts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landingOn]);
  useEffect(() => {
    landing.on = landingOn;
    if (landingOn) {
      landing.board = false;
      landing.p = 0;
    }
  }, [landingOn]);
  const seenStop = useRef(new Set<number>());
  const onLandingStop = useCallback(
    (i: number) => {
      const s = landingStops?.[i];
      if (!s || s.kind !== "room" || seenStop.current.has(i)) return;
      seenStop.current.add(i);
      const id = s.roomId;
      if (i === 2) {
        // the agent stop: a builder bot rebuilds this island, piece by piece
        setAgents((m) => ({ ...m, [id]: { who: "An agent", doing: "building this island", at: Date.now() - 45_000, key: (m[id]?.key ?? 0) + 1 } }));
        setTimeout(() => bumpBuild(id), 900);
      } else if (i === 3) {
        // the tribe stop: a vote and a note arrive
        setTimeout(() => fx.emit({ type: "petals", roomId: id }), 500);
        setTimeout(() => fx.emit({ type: "plane", roomId: id, from: null, mine: false }), 1400);
      } else if (i === 1 && !reduce) setTimeout(() => fx.emit({ type: "firework", roomId: id }), 700);
    },
    [landingStops, bumpBuild, reduce],
  );
  const onBoard = useCallback(
    (b: Boarding) => {
      localStorage.setItem("vt_avatar", b.avatar);
      localStorage.setItem("vt_name", b.name);
      localStorage.setItem("vt_intro_done", "1");
      setName(b.name);
      landing.board = true;
      setBoarded(true);
      // the landing fades as the airship sets down, then the world is theirs
      setTimeout(() => setLandingOn(false), 900);
      setTimeout(() => {
        setBoarded(false);
        if (b.joined) {
          setToast("Welcome aboard. Your account is ready: open Your room and connect your AI agent to build your island.");
          router.refresh();
        }
      }, 6200);
      setTimeout(() => guideStartRef.current(), 8000);
    },
    [router],
  );

  /* ---------- onboarding film ---------- */
  const startFilm = useCallback(() => {
    setProfile(null);
    setFocus(null);
    setTour(null);
    setFirstPerson(false);
    setSettings(false);
    setShot(null);
    setCinemaKey((k) => k + 1);
  }, []);
  const endFilm = useCallback(() => {
    localStorage.setItem("vt_intro_done", "1");
    setCinemaKey(0);
    setShot(null);
    setTimeout(() => guideStartRef.current(), 1800);
  }, []);

  /* ---------- profile ---------- */
  const openProfile = useCallback(
    (slug: string) => {
      setProfile(slug);
      sound.play("open", 0.7);
      fx.emit({ type: "did", what: "profile" });
      setPostcard(api.current?.snapshot() ?? null);
      if (!preview) window.history.pushState({ slug }, "", `/p/${slug}`);
    },
    [preview],
  );
  const closeProfile = useCallback(() => {
    setProfile(null);
    sound.play("close", 0.6);
    if (!preview) window.history.replaceState({}, "", "/");
  }, [preview]);

  // a postcard for a profile opened straight from a shared link, once the scene has drawn
  useEffect(() => {
    if (!loaded || !profile || postcard) return;
    const t = setTimeout(() => setPostcard(api.current?.snapshot() ?? null), 1400);
    return () => clearTimeout(t);
  }, [loaded, profile, postcard]);

  useEffect(() => {
    const onPop = () => {
      const m = location.pathname.match(/^\/p\/([^/]+)/);
      if (m) {
        const r = bySlug.get(m[1]);
        if (r) {
          api.current?.focusRoom(r.id);
          setFocus(r.id);
          setProfile(r.slug);
        }
      } else setProfile(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [bySlug]);

  /* ---------- trails: which room people walk to next ---------- */
  const recordVisit = useCallback(
    (id: string) => {
      if (lastRoom.current !== id && !preview && !cinemaRef.current)
        fetch("/api/visit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: lastRoom.current, to: id, visitor: visitorId() }) }).catch(() => {});
      if (lastRoom.current && lastRoom.current !== id && !preview) {
        const a = lastRoom.current;
        setTrailList((ts) => (ts.some((t) => t.a === a && t.b === id) ? ts.map((t) => (t.a === a && t.b === id ? { ...t, count: t.count + 1 } : t)) : [...ts, { a, b: id, count: 1 }]));
      }
      lastRoom.current = id;
    },
    [preview],
  );

  const selectRoom = useCallback(
    (id: string) => {
      setFocus(id);
      recordVisit(id);
    },
    [recordVisit],
  );

  const enterRoom = useCallback(
    (id: string | null) => {
      setStandingIn(id);
      if (id && !cinemaRef.current) fx.emit({ type: "did", what: "island" });
      if (id) {
        setFocus(id);
        recordVisit(id);
        sound.play("glass", 0.25);
        if (preview || cinemaRef.current) return;
        // a new island: stamp the passport
        const v = loadVisits();
        if (!v[id]) {
          v[id] = new Date().toISOString();
          saveVisits(v);
          setVisits(v);
          setStampFlash({ id, date: v[id], key: Date.now() });
          setTimeout(() => sound.play("stamp", 0.9), 260);
          // a new stamp earns coins
          fetch("/api/coins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "stamp", visitor: visitorId(), roomId: id }) })
            .then((r) => r.json())
            .then((j) => j.earned > 0 && setTimeout(() => setCoinsBurst({ amount: j.earned, key: Date.now() }), 1400))
            .catch(() => {});
        }
      }
    },
    [recordVisit, preview],
  );

  const flyTo = useCallback(
    (id: string) => {
      api.current?.focusRoom(id, { walk: true });
      selectRoom(id);
    },
    [selectRoom],
  );

  const toOverview = useCallback(() => {
    setFocus(null);
    setProfile(null);
    setTour(null);
    api.current?.overview();
  }, []);

  /* ---------- presence: where everyone stands ---------- */
  const avatarRef = useRef(avatar);
  avatarRef.current = avatar;
  const nameRef = useRef(name);
  nameRef.current = name;
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const cursor = useRef<number | null>(null);
  const emoteQueue = useRef<Emote | null>(null);
  const beatRef = useRef<() => void>(() => {});
  const viewerRoomRef = useRef(viewer?.roomId ?? null);
  const loadJar = useCallback(async () => {
    const j = await fetch("/api/jar").then((r) => r.json()).catch(() => null);
    if (j) setJar(j);
  }, []);
  const loadBridges = useCallback(async () => {
    const j = await fetch("/api/bridges").then((r) => r.json()).catch(() => null);
    if (Array.isArray(j?.bridges)) setBridgeList(j.bridges);
  }, []);
  const loadSocial = useCallback(async () => {
    const j = await fetch(`/api/social?visitor=${encodeURIComponent(visitorId())}`).then((r) => r.json()).catch(() => null);
    if (j && Array.isArray(j.polls)) setSocial(j);
  }, []);
  const socialRef = useRef(social);
  socialRef.current = social;
  const loadSocialRef = useRef(loadSocial);
  // many events can arrive in one beat: refresh the social layer once
  const socialSoon = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshSocial = useCallback(() => {
    if (socialSoon.current) clearTimeout(socialSoon.current);
    socialSoon.current = setTimeout(() => loadSocialRef.current(), 400);
  }, []);
  const loadJarRef = useRef(loadJar);
  const loadBridgesRef = useRef(loadBridges);
  /** offers someone made you: shown one at a time, oldest first */
  const checkOffers = useCallback(async () => {
    const j = await fetch(`/api/trades?visitor=${encodeURIComponent(visitorId())}`)
      .then((r) => r.json())
      .catch(() => null);
    const next: TradeView | undefined = j?.incoming?.[0];
    if (next) {
      setOffer((o) => o ?? next);
      sound.play("chime", 0.5);
    }
  }, []);
  const checkOffersRef = useRef(checkOffers);
  checkOffersRef.current = checkOffers;
  useEffect(() => {
    if (preview) return;
    // an offer that came in while you were away
    const t = setTimeout(() => checkOffersRef.current(), 4000);
    return () => clearTimeout(t);
  }, [preview]);
  useEffect(() => {
    if (preview) return;
    let stop = false;
    const me = visitorId().slice(0, 8);
    const beat = async () => {
      if (document.hidden) return;
      try {
        const p = api.current?.player();
        const emote = emoteQueue.current;
        emoteQueue.current = null;
        const res = await fetch("/api/presence", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ visitor: visitorId(), room: focusRef.current, x: p?.x, z: p?.z, avatar: avatarRef.current, name: nameRef.current, after: cursor.current ?? undefined, emote }),
        });
        const j = await res.json();
        if (stop) return;
        setOnline(j.online);
        setOthers(Array.isArray(j.others) ? j.others.filter((o: Other) => typeof o.x === "number") : []);
        setQuiet(Boolean(j.quiet));
        if (Array.isArray(j.owners)) setOwners((o) => (o.join() === j.owners.join() ? o : j.owners));
        // shared moments from everyone else on the map
        for (const e of Array.isArray(j.events) ? j.events : []) {
          if (e.actor && e.actor === me) continue;
          if (e.kind === "vote" && e.roomId) fx.emit({ type: "petals", roomId: e.roomId });
          if (e.kind === "launch" && e.roomId && !e.data?.scheduled) fx.emit({ type: "firework", roomId: e.roomId });
          // someone rang your bell: you can wave back
          if (e.kind === "bell" && e.roomId && e.roomId === viewerRoomRef.current && e.actor) {
            sound.play("glass", 0.9);
            setBell({ to: e.actor, name: typeof e.data?.name === "string" ? e.data.name : null, key: Date.now() });
          }
          if ((e.kind === "wave" || e.kind === "thanks") && e.data?.to === me && e.roomId) {
            const r = roomsRef.current.find((x) => x.id === e.roomId);
            const who = r?.profile.owner?.split(" ")[0] || (typeof e.data?.name === "string" && e.data.name) || "The owner";
            fx.emit({ type: "petals", roomId: e.roomId });
            sound.play("chime", 0.6);
            setToast(e.kind === "wave" ? `${who} waved back from ${r?.profile.name ?? "their island"}.` : `${who} said thank you for your coins.`);
          }
          if (e.kind === "coins" && e.roomId) fx.emit({ type: "coins", roomId: e.roomId });
          if (e.kind === "jar") {
            loadJarRef.current();
            if (e.data?.unlocked) {
              sound.play("chime", 0.8);
              setToast(e.data.unlocked === "lanterns" ? "The Tribe Center jar hit 100 coins. Sky lanterns now rise over the map every evening." : "The jar hit 400 coins. Hot air balloons now drift between the islands.");
            }
          }
          if (e.kind === "bridge") loadBridgesRef.current();
          // island chat: a bubble over whoever said it, and a line in the chat of that island
          if (e.kind === "chat" && e.roomId && typeof e.data?.text === "string") {
            fx.emit({ type: "say", actor: e.actor ?? "", text: e.data.text });
            chatBus.dispatchEvent(new CustomEvent<ChatLine>("line", { detail: { actor: e.actor ?? "", name: typeof e.data.name === "string" ? e.data.name : null, text: e.data.text, at: new Date().toISOString(), roomId: e.roomId } }));
          }
          if (["meetup", "poll", "crew", "mood", "stall"].includes(e.kind)) refreshSocial();
          // friends and paper-plane messages
          if (e.kind === "friend" && e.data?.to === me) {
            const who = typeof e.data?.name === "string" ? e.data.name : "A visitor";
            sound.play("chime", 0.6);
            setToast(e.data?.state === "accepted" ? `${who} accepted your friend request. Their name glows gold on the map.` : `${who} wants to be friends. Answer in your passport, under Mail.`);
            refreshSocial();
          }
          if (e.kind === "dm" && e.data?.to === me) {
            const who = typeof e.data?.name === "string" ? e.data.name : "A visitor";
            sound.play("whoosh", 0.6);
            setToast(`A paper plane from ${who} landed in your passport mailbox.`);
            refreshSocial();
          }
          // news from islands you follow
          if (e.roomId && socialRef.current?.following?.includes(e.roomId) && ["launch", "rebuild", "meetup"].includes(e.kind) && !(e.kind === "launch" && e.data?.scheduled) && !(e.kind === "meetup" && e.data?.state !== "scheduled")) {
            const r = roomsRef.current.find((x) => x.id === e.roomId);
            if (r) {
              fx.emit({ type: "plane", roomId: r.id, from: null, mine: false });
              sound.play("whoosh", 0.5);
              setToast(e.kind === "launch" ? `${r.profile.name}, which you follow, just launched: ${typeof e.data?.text === "string" ? e.data.text : "something new"}.` : e.kind === "rebuild" ? `${r.profile.name}, which you follow, just rebuilt their island.` : `${r.profile.name}, which you follow, scheduled a meetup. See it on their profile.`);
            }
          }
          if (e.kind === "note" && e.roomId) fx.emit({ type: "plane", roomId: e.roomId, from: typeof e.data?.x === "number" && typeof e.data?.z === "number" ? [e.data.x, e.data.z] : null, mine: false });
          if (e.kind === "emote" && e.actor && typeof e.data?.emote === "string") fx.emit({ type: "emote", actor: e.actor, emote: e.data.emote });
          if ((e.kind === "raise" || e.kind === "rebuild") && e.roomId) liveRoomRef.current(e.roomId, e.kind);
          // an owner answered your question, or signed your card: it comes back to you
          if ((e.kind === "answer" || e.kind === "signed") && e.roomId && e.data?.to === me) {
            const r = roomsRef.current.find((x) => x.id === e.roomId);
            const who = r?.profile.owner?.split(" ")[0] ?? r?.profile.name ?? "An owner";
            if (e.kind === "answer") {
              fx.emit({ type: "petals", roomId: e.roomId });
              setToast(e.data?.by === "agent" ? `${who}'s AI agent answered your question. Open ${r?.profile.name ?? "their island"} to read it.` : `${who} answered your question. Open ${r?.profile.name ?? "their island"} to read it.`);
            } else {
              fx.emit({ type: "petals", roomId: e.roomId });
              setToast(`${who} signed your ${r?.profile.name ?? ""} card. See it in your passport.`);
            }
            sound.play("chime", 0.6);
          }
          // card trades: an offer for you, or an answer to yours
          if (e.kind === "trade" && e.data?.to === me) {
            const who = typeof e.data?.from === "string" ? e.data.from : "A visitor";
            if (e.data?.state === "offer") checkOffersRef.current();
            else if (e.data?.state === "accepted") {
              refreshCards();
              sound.play("chime", 0.6);
              setToast(e.data?.gift ? `${who} took your card. Nice gift.` : `${who} took your trade. Your new card is in your passport.`);
            } else if (e.data?.state === "declined") setToast(`${who} said no thanks to your trade.`);
          }
          if (e.kind === "agent" && e.roomId) {
            const id: string = e.roomId;
            const who = typeof e.data?.who === "string" ? e.data.who : null;
            const doing = typeof e.data?.doing === "string" ? e.data.doing.slice(0, 40) : "working";
            setAgents((m) => ({ ...m, [id]: { who, doing, at: Date.now(), key: (m[id]?.key ?? 0) + 1 } }));
          }
          if (e.kind === "delivery" && e.roomId) {
            fx.emit({ type: "petals", roomId: e.roomId });
            loadQuestsRef.current();
          }
        }
        if (typeof j.cursor === "number") cursor.current = Math.max(cursor.current ?? 0, j.cursor);
      } catch {}
    };
    beatRef.current = beat;
    // stamps from before coins existed still earn them (each island pays once, on the server)
    if (!sessionStorage.getItem("vt_stamp_coins")) {
      sessionStorage.setItem("vt_stamp_coins", "1");
      for (const id of Object.keys(loadVisits()).slice(0, 60))
        fetch("/api/coins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "stamp", visitor: visitorId(), roomId: id }) }).catch(() => {});
    }
    loadJarRef.current();
    loadBridgesRef.current();
    loadSocialRef.current();
    beat();
    const t = setInterval(beat, 2500);
    // meetups start and stalls open with time, not only with events
    const t2 = setInterval(() => !document.hidden && loadSocialRef.current(), 60_000);
    return () => {
      stop = true;
      clearInterval(t);
      clearInterval(t2);
    };
  }, [preview]);

  const sendEmote = useCallback((e: Emote) => {
    emoteQueue.current = e;
    beatRef.current();
    fx.emit({ type: "did", what: "emote" });
  }, []);

  async function sendNote(roomId: string, n: string, text: string): Promise<string | null> {
    const p = api.current?.player();
    const res = await fetch("/api/guestbook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomId, name: n, text, x: p?.x, z: p?.z, visitor: visitorId() }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) return j.error ?? "The note did not send. Check your connection and try again.";
    setNoteFor(null);
    fx.emit({ type: "plane", roomId, from: p ? [p.x, p.z] : null, mine: true });
    fx.emit({ type: "did", what: "note" });
    const r = byId.get(roomId);
    setToast(`Your note is flying to ${r ? `${r.profile.name}’s` : "their"} mailbox.`);
    return null;
  }

  /* ---------- scheduled launches: fireworks at zero, and the reminders you set ---------- */
  useEffect(() => {
    if (preview) return;
    const fired = new Set<string>();
    const check = (first: boolean) => {
      const now = Date.now();
      const rem = loadReminders();
      let changed = false;
      for (const r of roomsRef.current) {
        if (!r.launch || fired.has(r.id)) continue;
        const at = Date.parse(r.launch.at);
        if (at > now) continue;
        fired.add(r.id);
        // it went off a while ago: only the reminder is news
        if (now - at < 10 * 60_000) for (let i = 0; i < 4; i++) setTimeout(() => fx.emit({ type: "firework", roomId: r.id }), i * 700);
        if (rem[r.id]) {
          setToast(first && now - at > 60_000 ? `${r.profile.name} launched while you were away: ${rem[r.id].text}` : `${r.profile.name} just launched: ${rem[r.id].text}`);
          sound.play("chime", 0.7);
          delete rem[r.id];
          changed = true;
        } else if (now - at < 60_000 && socialRef.current?.following?.includes(r.id)) {
          // an island you follow: its scheduled launch reaches you as a paper plane
          fx.emit({ type: "plane", roomId: r.id, from: null, mine: false });
          setToast(`${r.profile.name}, which you follow, just launched: ${r.launch.text}`);
          sound.play("chime", 0.7);
        }
      }
      for (const id of Object.keys(rem)) if (Date.parse(rem[id].at) < now - 864e5 * 7) (delete rem[id], (changed = true));
      if (changed) saveReminders(rem);
    };
    const t0 = setTimeout(() => check(true), 3000);
    const t = setInterval(() => check(false), 1000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [preview]);

  useEffect(() => {
    if (!coinsBurst) return;
    const t = setTimeout(() => setCoinsBurst(null), 2600);
    return () => clearTimeout(t);
  }, [coinsBurst]);

  /* ---------- the talking mainframe: walk up and the owner says hello, once per visit ---------- */
  const [speaking, setSpeaking] = useState<string | null>(null);
  const heard = useRef(new Set<string>());
  const voice = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (!near || preview || cinema || sound.muted || heard.current.has(near)) return;
    const r = byId.get(near);
    if (!r?.hasIntro) return;
    heard.current.add(near);
    voice.current?.pause();
    const a = new Audio(`/api/intro?room=${encodeURIComponent(near)}`);
    a.volume = Math.max(0.2, sound.sfxVolume);
    a.onended = () => setSpeaking(null);
    voice.current = a;
    a.play().then(() => setSpeaking(near)).catch(() => setSpeaking(null));
  }, [near, byId, preview, cinema]);
  useEffect(() => () => voice.current?.pause(), []);

  const swap = useMemo(() => swapPartners(rooms.map((r) => r.id)), [rooms]);
  const life = useMemo(() => ({ owners, bridges: bridgeList, jar, swap }), [owners, bridgeList, jar, swap]);
  const friendIds = useMemo(() => (social?.friends ?? []).filter((f) => f.state === "friends").map((f) => f.id), [social?.friends]);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea");
      if (cinema) {
        if (e.key === "Escape" || e.key === "Enter") endFilm();
        return;
      }
      if (photo) return;
      if (e.key === "Escape") {
        if (noteFor) setNoteFor(null);
        else if (passport) setPassport(false);
        else if (emoteOpen) setEmoteOpen(false);
        else if (settings) setSettings(false);
        else if (searchOpen) setSearchOpen(false);
        else if (picking && !firstVisit) setPicking(false);
        else if (profile) closeProfile();
        else if (tour) setTour(null);
        else if (lantern) setLantern(null);
        else if (focus) toOverview();
      }
      if (typing || picking || noteFor) return;
      if ((e.key === "p" || e.key === "P") && !profile && !e.metaKey && !e.ctrlKey) {
        setPassport((v) => !v);
        setSettings(false);
      }
      if ((e.key === "c" || e.key === "C") && !profile && !passport && !e.metaKey && !e.ctrlKey) {
        setPhoto(true);
        setSettings(false);
        setFirstPerson(false);
        sound.play("latch", 0.5);
      }
      if (e.key === "/" || (e.key === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "m" && !profile) {
        setFirstPerson(false);
        toOverview();
      }
      if ((e.key === "v" || e.key === "V") && !profile && !searchOpen) {
        setFirstPerson((f) => !f);
        sound.play("select", 0.4);
      }
      if (e.key === "+" || e.key === "=") api.current?.zoom(1.25);
      if (e.key === "-") api.current?.zoom(0.8);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ---------- guided tour ---------- */
  const tourOrder = useMemo(
    () =>
      tourList
        ? tourList.ids.map((id) => rooms.find((r) => r.id === id)).filter((r): r is PublicRoom => Boolean(r))
        : [...rooms].sort((a, b) => Math.atan2(a.gy - 0.5, a.gx - 0.5) - Math.atan2(b.gy - 0.5, b.gx - 0.5)),
    [rooms, tourList],
  );
  useEffect(() => {
    if (!tour) return;
    const r = tourOrder[tour.i % tourOrder.length];
    api.current?.focusRoom(r.id, { walk: true });
    setFocus(r.id);
    const t = setTimeout(() => {
      if (tour.i + 1 >= tourOrder.length) {
        setTour(null);
        if (tourList) setToast(`That's the whole “${tourList.title}” collection.`);
        setTourList(null);
        toOverview();
      } else setTour({ i: tour.i + 1 });
    }, 5200);
    return () => clearTimeout(t);
  }, [tour, tourOrder, toOverview, tourList]);

  /** jump to a random island, one you haven't stamped if there are any left */
  const surprise = useCallback(() => {
    const fresh = rooms.filter((r) => !visits[r.id] && r.id !== focus);
    const pool = fresh.length ? fresh : rooms.filter((r) => r.id !== focus);
    const r = pool[Math.floor(Math.random() * pool.length)];
    if (!r) return;
    setProfile(null);
    setTour(null);
    sound.play("pluck", 0.5);
    flyTo(r.id);
    setToast(fresh.length ? `Off to ${r.profile.name}, an island you haven't stamped yet.` : `Off to ${r.profile.name}.`);
  }, [rooms, visits, focus, flyTo]);

  /* ---------- judge demo: a scripted minute of the world's moments, then the tour ---------- */
  const demoRan = useRef(false);
  useEffect(() => {
    if (!demo || !loaded || !rooms.length || demoRan.current) return;
    demoRan.current = true;
    const pickRoom = (i: number) => rooms[i % rooms.length].id;
    const lit = rooms.filter((r) => r.beacon);
    const steps: [number, () => void][] = [
      [600, () => setToast("Demo: night sky, a few live moments, then a tour of every island.")],
      // the whale takes about 12 s to surface, so it goes first and the rest play while it rises
      [700, () => fx.emit({ type: "whale" })],
      [2400, () => fx.emit({ type: "firework", roomId: lit[0]?.id ?? pickRoom(0) })],
      [3400, () => fx.emit({ type: "firework", roomId: lit[1]?.id ?? pickRoom(3) })],
      [5000, () => fx.emit({ type: "petals", roomId: pickRoom(1) })],
      [7000, () => fx.emit({ type: "plane", roomId: pickRoom(2), from: null, mine: false })],
      [26000, () => setTour({ i: 0 })],
    ];
    steps.forEach(([ms, fn]) => setTimeout(fn, ms));
  }, [demo, loaded, rooms]);
  useEffect(
    () =>
      fx.on((e) => {
        if (e.type === "whale-seen") setToast("A cloud whale is passing below the islands.");
      }),
    [],
  );

  /* ---------- field guide: "Show me" ---------- */
  function showGuide(id: StepId) {
    const here = focus ? byId.get(focus) : null;
    const unvisited = rooms.find((r) => !visits[r.id]) ?? rooms[0];
    const some = here ?? unvisited;
    setProfile(null);
    switch (id) {
      case "island":
        if (unvisited) flyTo(unvisited.id);
        break;
      case "profile":
      case "vote":
        if (some) openProfile(some.slug);
        break;
      case "note":
        if (some) setNoteFor(some.id);
        break;
      case "emote":
        setEmoteOpen(true);
        break;
      case "lantern":
        setSearchOpen(true);
        break;
      case "courier": {
        const q = quests[0];
        if (q) flyTo(q.roomId);
        else setToast("No parcels are waiting right now. Owners post asks from their studio, so check back soon, or skip this one.");
        break;
      }
      case "passport":
        setPassport(true);
        break;
      case "photo":
        setPhoto(true);
        break;
      case "firstperson":
        setFirstPerson(true);
        break;
      case "sky":
        setSettings(true);
        break;
      case "ownroom":
        guide.mark("ownroom");
        window.location.href = "/studio";
        break;
    }
  }

  /* ---------- votes ---------- */
  async function vote(roomId: string, value: -1 | 1) {
    if (!viewer) {
      setToast("Sign in as a member to vote.");
      sound.play("error", 0.5);
      return;
    }
    const cur = votes[roomId] ?? 0;
    const next = cur === value ? 0 : value;
    const res = await fetch("/api/votes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, value: next, visitor: visitorId() }) });
    const j = await res.json();
    if (!res.ok) {
      setToast(j.error ?? "Your vote did not count. Try again.");
      sound.play("error", 0.5);
      return;
    }
    sound.play(next === 0 ? "unvote" : "vote", 0.7);
    if (next === 1) fx.emit({ type: "did", what: "vote" });
    if (next === 1) fx.emit({ type: "petals", roomId });
    setVotes((v) => ({ ...v, [roomId]: next }));
    const before = byId.get(roomId);
    setRooms((rs) => rs.map((r) => (r.id === roomId ? { ...r, net: j.net } : r)));
    if (before) {
      const tb = tiles(before.net);
      const ta = tiles(j.net);
      if (ta > tb) {
        setToast(`${j.net} net votes. ${before.profile.name}'s island rose to ${ta} tiers.`);
        sound.play("grow", 0.6);
      } else if (ta < tb) setToast(`${j.net} net votes. ${before.profile.name} sank to ${ta} ${ta === 1 ? "tier" : "tiers"}.`);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  function pick(a: string, n: string) {
    localStorage.setItem("vt_avatar", a);
    if (n.trim()) localStorage.setItem("vt_name", n.trim().slice(0, 24));
    else localStorage.removeItem("vt_name");
    setAvatar(a);
    setName(n.trim() || null);
    setPicking(false);
    sound.unlock();
    sound.play("confirm", 0.6);
    if (firstVisit) {
      setFirstVisit(false);
      startFilm();
    }
  }

  const focusRoom = focus ? byId.get(focus) : null;
  const profileRoom = profile ? bySlug.get(profile) : null;
  const nearRoom = near ? byId.get(near) : null;
  const beacons = rooms.filter((r) => r.beacon);
  const chatRoom = !preview && standingIn ? byId.get(standingIn) ?? null : null;

  return (
    <div className={`world${landingOn ? " is-landing" : ""}${focus ? " is-focused" : ""}${profile ? " has-profile" : ""}${cinema ? " is-cinema" : ""}${firstPerson ? " is-fp" : ""}${photo ? " is-photo" : ""}`} data-ready={loaded} data-mode={mode}>
      {mounted && avatar && (
        <Scene
          rooms={rooms}
          avatar={avatar}
          playerName={name}
          hoverId={hover}
          focusId={focus}
          nearId={near}
          newIds={newIds}
          others={others}
          onVisitor={preview ? undefined : setTribeOf}
          npcCount={preview ? 2 : Math.max(3, Math.min(6, 6 - others.length))}
          reduce={reduce}
          builds={builds}
          rising={rising}
          weather={weatherMap}
          trails={trailList}
          quests={preview ? undefined : quests}
          carrying={carrying?.id ?? null}
          onQuest={(id) => flyTo(id)}
          guideBird={guide.ready && Boolean(guide.state?.started) && !guide.state?.hidden && !guide.finished}
          lantern={lantern}
          frozen={Boolean(profile || jarOpen || tribeOf || offer || searchOpen || picking || cinema || passport || noteFor || (landingOn && !boarded))}
          agents={agents}
          life={preview ? undefined : life}
          onJar={preview ? undefined : () => setJarOpen(true)}
          onSwap={(id) => flyTo(id)}
          social={preview ? null : social}
          friends={friendIds}
          onSocialOpen={(id) => {
            const r = byId.get(id);
            if (r) openProfile(r.slug);
          }}
          landingStops={landingStops}
          start={start}
          apiRef={api}
          onHover={setHover}
          onEnterRoom={enterRoom}
          onSelectRoom={selectRoom}
          onOpenProfile={(id) => {
            const r = byId.get(id);
            if (r) openProfile(r.slug);
          }}
          onNear={setNear}
          onPlot={() => (window.location.href = "/studio")}
          onMode={setMode}
          onReady={onReady}
          firstPerson={firstPerson}
          onExitFirstPerson={() => setFirstPerson(false)}
          cinemaKey={cinemaKey}
          onCinemaShot={(i, total, dur, caption) => setShot({ i, total, dur, caption })}
          onCinemaEnd={endFilm}
          timeMode={timeMode}
          rain={rain}
          onEmote={sendEmote}
          open={openMap}
        />
      )}

      {!loaded && (
        <div className="veil" aria-live="polite">
          <div className="veil-inner">
            <svg viewBox="0 0 120 64" aria-hidden className="veil-isle">
              <path d="M8 20 h104 l-16 14 l-20 18 l-16 8 l-16 -8 l-20 -18 z" className="rock" />
              <rect x="8" y="14" width="104" height="8" rx="4" className="grass" />
            </svg>
            <p>Raising the islands</p>
            <div className="veil-bar">
              <span style={{ width: `${Math.round(progress)}%` }} />
            </div>
          </div>
        </div>
      )}

      {landingOn && landingStops && (
        <Landing
          stops={landingStops}
          byId={byId}
          avatar={avatar ?? DEFAULT_AVATAR}
          name={name}
          ready={loaded}
          onAvatar={(a) => setAvatar(a)}
          onStop={onLandingStop}
          onBoard={onBoard}
        />
      )}

      {cinema && (
        <div className="film" aria-live="polite">
          <div className="bar top" />
          <div className="bar bottom" />
          {shot && (
            <div className="cut" key={`cut${shot.i}`} style={{ ["--dur" as string]: `${shot.dur}s` }} />
          )}
          {shot && (
            <div className={`caption${shot.i === 0 ? " title-card" : ""}`} key={shot.i} style={{ ["--dur" as string]: `${shot.dur}s` }}>
              <span className="kicker">{shot.caption.kicker}</span>
              <h2>
                {shot.caption.title.split(" ").map((word, n) => (
                  <Fragment key={n}>
                    <span style={{ animationDelay: `${0.35 + n * 0.09}s` }}>{word}</span>{" "}
                  </Fragment>
                ))}
              </h2>
              <p>{shot.caption.body}</p>
            </div>
          )}
          <div className="film-foot">
            <div className="ticks" aria-hidden>
              {shot && Array.from({ length: shot.total }, (_, n) => <span key={n} className={n < shot.i ? "done" : n === shot.i ? "now" : ""} style={n === shot.i ? { ["--dur" as string]: `${shot.dur}s` } : undefined} />)}
            </div>
            <button className="skip" onClick={endFilm}>
              Skip intro <kbd>Esc</kbd>
            </button>
          </div>
        </div>
      )}

      {/* ---------- chrome ---------- */}
      <header className="chrome top">
        <div className="brand">
          <Link
            href="/"
            className="wordmark"
            onClick={(e) => {
              e.preventDefault();
              toOverview();
            }}
          >
            <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
              <path d="M3 13 h20 l-4 5 l-6 6 l-6 -6 z" fill="currentColor" opacity=".25" />
              <path d="M7 13 V9 a6 6 0 0 1 12 0 V13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M3 13 h20" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
            Vibe Tribe
          </Link>
          <span className="count hide-sm">
            {rooms.length} islands{online ? `, ${online} ${online === 1 ? "visitor" : "visitors"} here now` : ""}
          </span>
        </div>
        <nav className="actions">
          <button className="ghost" onClick={() => setSearchOpen(true)}>
            Find a room <kbd className="hide-sm">/</kbd>
          </button>
          {viewer?.isAdmin && (
            <Link className="ghost hide-sm" href="/admin">
              Review queue
            </Link>
          )}
          <Link className="lit" href="/studio">
            {viewer ? "Your room" : "Open your room"}
          </Link>
        </nav>
      </header>

      {preview && (
        <div className="preview-banner" role="status">
          {liveNote ?? preview.banner}
          {preview.live && !liveNote && <span className="live-dot">Watching for new drafts from your agent</span>}
        </div>
      )}

      {focusRoom && !profile && (
        <div className="room-hint" key={focusRoom.id} style={{ ["--accent" as string]: focusRoom.spec?.accent ?? "#FFB547" }}>
          <div className="hint-text">
            {mounted && hours.get(focusRoom.id) && (
              <span className={`open-pill${hours.get(focusRoom.id)!.open ? " is-open" : ""}`}>{openLabel(hours.get(focusRoom.id)!, clock)}</span>
            )}
            <strong>{focusRoom.profile.name}</strong>
            <span>{focusRoom.profile.tagline}</span>
            {weatherMap[focusRoom.id] && <span className="wx-line">{weatherLine(weatherMap[focusRoom.id])}</span>}
          </div>
          {!preview &&
            (() => {
              const ask = quests.find((q) => q.roomId === focusRoom.id);
              if (carrying && carrying.roomId !== focusRoom.id) {
                const from = byId.get(carrying.roomId)?.profile.name ?? "their";
                return (
                  <div className="quest-box">
                    <span>
                      Could {focusRoom.profile.name} help {from}? They are looking for “{carrying.ask}”.
                    </span>
                    {standingIn === focusRoom.id ? (
                      <button className="lit small" onClick={() => deliver(focusRoom.id)} disabled={delivering}>
                        Hand over the parcel
                      </button>
                    ) : (
                      <span className="hint-sub">Walk onto this island to hand it over.</span>
                    )}
                  </div>
                );
              }
              if (ask && carrying?.id !== ask.id)
                return (
                  <div className="quest-box">
                    <span>
                      <b>Looking for</b> “{ask.ask}”
                    </span>
                    <button className="ghost small" onClick={() => pickUp(ask)}>
                      Carry this ask to someone who fits
                    </button>
                  </div>
                );
              return null;
            })()}
          <button className="lit small" onClick={() => openProfile(focusRoom.slug)}>
            {near === focusRoom.id ? (touch ? "Open profile" : "Open profile (E)") : `Meet ${focusRoom.profile.owner?.split(" ")[0] ?? focusRoom.profile.name}`}
          </button>
          <span className="hint-sub">
            {near === focusRoom.id ? "You're at the mainframe" : "or walk up to the glowing mainframe"}
            {!preview && (
              <>
                {" · "}
                <button className="link-btn" onClick={() => setNoteFor(focusRoom.id)}>
                  Send a paper-plane note
                </button>
              </>
            )}
          </span>
        </div>
      )}

      {!focus && !profile && beacons.length > 0 && (
        <div className="tonight">
          <span className="tonight-label">Launched this week</span>
          {beacons.map((r) => (
            <button key={r.id} onClick={() => flyTo(r.id)}>
              <b>{r.profile.name}</b> {r.beacon!.text}
            </button>
          ))}
        </div>
      )}

      <footer className="chrome bottom">
        <div className="you">
          <button className="avatar-btn" onClick={() => setPicking(true)} aria-label="Change your character">
            {avatar && <img src={`/assets/chars/previews/${avatar}.png`} alt="" />}
          </button>
          <span className="hint">
            {tour
              ? `Tour: ${tour.i + 1} of ${tourOrder.length}`
              : touch
                ? "Tap to walk, drag to look around, pinch to zoom"
                : firstPerson
                  ? "WASD to walk, drag or arrows to look, V to step back out"
                  : "WASD to walk, drag to look around, scroll to zoom, V for first person"}
          </span>
        </div>
        <div className="zoom">
          {guide.ready && (guide.state?.hidden || !guide.state?.started) && (
            <button onClick={guide.show} className="hide-sm">
              Field guide
            </button>
          )}
          {!preview && (
            <button onClick={surprise} aria-label="Jump to a random island" title="Jump to a random island">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
                <rect x="4" y="4" width="16" height="16" rx="3.5" />
                <circle cx="9" cy="9" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="15" cy="15" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="15" cy="9" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="9" cy="15" r="1.2" fill="currentColor" stroke="none" />
              </svg>
            </button>
          )}
          {tour ? (
            <button onClick={() => (setTour(null), setTourList(null))}>Stop tour</button>
          ) : (
            <button onClick={() => setTour({ i: 0 })} className="hide-sm">
              Take the tour
            </button>
          )}
          {mode !== "overview" && (
            <button onClick={toOverview} aria-label="Show the whole map">
              Map
            </button>
          )}
          {mode !== "follow" && (
            <button
              onClick={() => {
                setFocus(null);
                api.current?.follow();
              }}
              className="hide-sm"
            >
              Find me
            </button>
          )}
          <span className="emote-anchor">
            <button aria-label="Emote" aria-expanded={emoteOpen} title="Emote (1 to 4)" onClick={() => setEmoteOpen((v) => !v)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M8.5 14.5q3.5 3 7 0" />
                <circle cx="9" cy="10" r=".6" fill="currentColor" />
                <circle cx="15" cy="10" r=".6" fill="currentColor" />
              </svg>
            </button>
            {emoteOpen && <EmoteTray onPick={(e) => api.current?.emote(e)} onClose={() => setEmoteOpen(false)} />}
          </span>
          <button
            aria-label="Photo mode"
            title="Photo mode (C)"
            onClick={() => {
              setPhoto(true);
              setSettings(false);
              setFirstPerson(false);
              sound.play("latch", 0.5);
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
          </button>
          <button className="passport-btn" aria-label={`Passport, ${rooms.filter((r) => visits[r.id]).length} of ${rooms.length} islands`} title="Passport (P)" onClick={() => setPassport(true)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
              <rect x="5" y="3" width="14" height="18" rx="2" />
              <circle cx="12" cy="10.5" r="3" />
              <path d="M9 16.5h6" strokeLinecap="round" />
            </svg>
            <span key={rooms.filter((r) => visits[r.id]).length} className="pp-count">
              {rooms.filter((r) => visits[r.id]).length}/{rooms.length}
            </span>
            {(social?.unread ?? 0) + (social?.friends?.filter((f) => f.state === "incoming").length ?? 0) > 0 && (
              <span className="pp-mail" aria-label="New mail">
                {(social?.unread ?? 0) + (social?.friends?.filter((f) => f.state === "incoming").length ?? 0)}
              </span>
            )}
          </button>
          <button
            aria-pressed={firstPerson}
            onClick={() => {
              setFirstPerson((f) => !f);
              sound.play("select", 0.4);
            }}
            title="Switch view (V)"
          >
            {firstPerson ? "Third person" : "First person"}
          </button>
          <button aria-label="Zoom out" onClick={() => api.current?.zoom(0.8)}>
            −
          </button>
          <button aria-label="Zoom in" onClick={() => api.current?.zoom(1.25)}>
            +
          </button>
          <button
            aria-label="Sound settings"
            aria-expanded={settings}
            onClick={() => {
              sound.unlock();
              setSettings((s) => !s);
            }}
          >
            {muted ? (
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
                <path d="M17 9l5 6M22 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
                <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            )}
          </button>
        </div>
      </footer>

      {settings && !cinema && (
        <div className="settings" role="dialog" aria-label="Sound and sky settings">
          <label className="slider">
            <span>
              Music <b>{Math.round(snd.music * 100)}%</b>
            </span>
            <input type="range" min={0} max={100} value={Math.round(snd.music * 100)} onChange={(e) => sound.setMusicVolume(Number(e.target.value) / 100)} />
          </label>
          <label className="slider">
            <span>
              Effects <b>{Math.round(snd.sfx * 100)}%</b>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(snd.sfx * 100)}
              onChange={(e) => sound.setSfxVolume(Number(e.target.value) / 100)}
              onPointerUp={() => sound.play("click", 0.8)}
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={muted} onChange={(e) => sound.setMuted(e.target.checked)} /> Mute everything
          </label>
          <div className="seg-field">
            <span>Sky</span>
            <div className="seg" role="radiogroup" aria-label="Time of day">
              {TIME_MODES.map((t) => (
                <button key={t.id} role="radio" aria-checked={timeMode === t.id} className={timeMode === t.id ? "on" : ""} onClick={() => setSky(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
            {timeMode === "live" && (
              <small className="muted">It's {clock.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} where you are, so the islands match.</small>
            )}
          </div>
          <div className="seg-field">
            <span>Weather</span>
            <div className="seg" role="radiogroup" aria-label="Weather">
              {(["live", "clear", "rain"] as WeatherMode[]).map((w) => (
                <button key={w} role="radio" aria-checked={weather === w} className={weather === w ? "on" : ""} onClick={() => setWeatherMode(w)}>
                  {w === "live" ? "Live" : w === "clear" ? "Clear" : "Rain"}
                </button>
              ))}
            </div>
            {weather === "live" && <small className="muted">Votes send petals, launches fire fireworks, a quiet hour brings rain.</small>}
          </div>
          <p className="muted small-print">Saved on this device.</p>
          <div className="settings-actions">
            <button className="ghost small" onClick={() => setPicking(true)}>
              Change character
            </button>
            <button className="ghost small" onClick={startFilm}>
              Replay intro
            </button>
          </div>
        </div>
      )}

      {nearRoom && touch && !profile && focus !== nearRoom.id && (
        <button className="lit near-btn" onClick={() => openProfile(nearRoom.slug)}>
          Open {nearRoom.profile.name}
        </button>
      )}

      {carrying && !cinema && (
        <div className="carry-chip" role="status">
          <span className="parcel-icon" aria-hidden />
          <span>
            Carrying {byId.get(carrying.roomId)?.profile.name ?? "an"}’s ask: “{carrying.ask}”
          </span>
          <button
            className="link-btn"
            onClick={() => {
              const ids = matchNeed(rooms.filter((r) => r.id !== carrying.roomId), carrying.ask).map((m) => m.room.id);
              if (!ids.length) return setToast("The lantern bird found no island for that. Try one you know.");
              setLantern((l) => ({ need: carrying.ask, ids, n: (l?.n ?? 0) + 1 }));
              toOverview();
            }}
          >
            Ask the lantern bird
          </button>
          <button className="link-btn" onClick={putBack}>
            Put it back
          </button>
        </div>
      )}

      {ceremony && byId.get(ceremony.id) && !cinema && (
        <div className="ceremony" key={ceremony.key} role="status">
          <span className="ceremony-kicker">{ceremony.kind === "raise" ? "A new island is rising" : "An island just changed"}</span>
          <strong>{byId.get(ceremony.id)!.profile.name}</strong>
          <span>{ceremony.kind === "raise" ? "Approved a moment ago. Watch it build itself, then go and say hello." : "Its owner's new version was just approved."}</span>
          <div className="ceremony-actions">
            <button
              className="lit small"
              onClick={() => {
                flyTo(ceremony.id);
                setCeremony(null);
              }}
            >
              Go see it
            </button>
            <button className="ghost small" onClick={() => setCeremony(null)}>
              Later
            </button>
          </div>
        </div>
      )}

      {!cinema && !picking && !photo && <FieldGuide guide={guide} onShow={showGuide} member={Boolean(viewer?.isMember)} />}

      {lantern && !profile && (
        <div className="lantern-card" role="status" aria-label="Islands the lantern bird found">
          <p>
            The lantern bird found {lantern.ids.length === 1 ? "one island" : `${lantern.ids.length} islands`} for “{lantern.need}”
          </p>
          <ol>
            {lantern.ids.map((id) => {
              const r = byId.get(id);
              if (!r) return null;
              return (
                <li key={id}>
                  <button onClick={() => flyTo(id)}>
                    <i style={{ background: r.spec?.accent ?? "#F4B860" }} aria-hidden />
                    <b>{r.profile.name}</b>
                    <span>{r.profile.category}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <button className="ghost small" onClick={() => setLantern(null)}>
            Let it fly home
          </button>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {speaking && byId.get(speaking) && (
        <div className="speaking" role="status">
          <span className="intro-wave on" aria-hidden>
            <i />
            <i />
            <i />
            <i />
          </span>
          {byId.get(speaking)!.profile.owner?.split(" ")[0] ?? byId.get(speaking)!.profile.name} is saying hello
          <button
            className="ghost small"
            onClick={() => {
              voice.current?.pause();
              setSpeaking(null);
            }}
          >
            Stop
          </button>
        </div>
      )}
      {coinsBurst && <CoinsBurst key={coinsBurst.key} amount={coinsBurst.amount} />}
      {bell && (
        <BellCall
          key={bell.key}
          name={bell.name}
          onClose={() => setBell(null)}
          onWave={async () => {
            const r = await fetch("/api/bell", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "wave", to: bell.to }) }).catch(() => null);
            if (r?.ok && viewer?.roomId) fx.emit({ type: "petals", roomId: viewer.roomId });
            return Boolean(r?.ok);
          }}
        />
      )}
      {jarOpen && <JarDialog jar={jar} onClose={() => setJarOpen(false)} onGiven={loadJar} />}

      {stampFlash && byId.get(stampFlash.id) && (
        <StampFlash key={stampFlash.key} room={byId.get(stampFlash.id)!} date={stampFlash.date} count={rooms.filter((r) => visits[r.id]).length} total={rooms.length} />
      )}

      {passport && (
        <Passport
          rooms={rooms}
          visits={visits}
          name={name}
          avatar={avatar ?? DEFAULT_AVATAR}
          onClose={() => setPassport(false)}
          onGo={(id) => {
            setPassport(false);
            flyTo(id);
          }}
          social={social}
          others={others}
          onSocial={loadSocial}
          onFollowing={(ids) => setSocial((s) => (s ? { ...s, following: ids } : s))}
        />
      )}

      {tribeOf && (
        <VisitorTribe
          who={tribeOf}
          rooms={rooms}
          myName={name}
          onClose={() => setTribeOf(null)}
          friend={social?.friends?.find((f) => f.id === tribeOf)}
          onFriends={loadSocial}
        />
      )}
      {chatRoom && !profile && !cinema && !photo && !passport && (
        <IslandChat
          key={`chat-${chatRoom.id}`}
          room={chatRoom}
          live={Boolean(social?.meetups.some((m) => m.roomId === chatRoom.id && meetupLive(m)))}
          others={others.filter((o) => Math.abs(o.x - chatRoom.gx * CELL) < HALF + 0.3 && Math.abs(o.z - chatRoom.gy * CELL) < HALF + 0.3).length}
          onSaid={(text) => fx.emit({ type: "say", actor: "me", text })}
        />
      )}
      {offer && !tribeOf && (
        <TradeOffer
          offer={offer}
          rooms={rooms}
          onDone={(accepted, msg) => {
            setOffer(null);
            if (accepted && msg) setToast(msg);
            // the next one waiting, if any
            setTimeout(() => checkOffersRef.current(), 600);
          }}
        />
      )}

      {noteFor && byId.get(noteFor) && <NoteComposer room={byId.get(noteFor)!} name={name} onClose={() => setNoteFor(null)} onSent={(n, t) => sendNote(noteFor, n, t)} />}

      {photo && <PhotoMode snapshot={() => api.current?.snapshot("image/png") ?? null} onClose={() => setPhoto(false)} name={name} />}

      {picking && <CharacterPicker current={avatar ?? DEFAULT_AVATAR} name={name ?? ""} onPick={pick} onClose={() => setPicking(false)} first={firstVisit} />}

      {profileRoom && (
        <ProfilePanel
          room={profileRoom}
          rooms={rooms}
          trails={trails}
          postcard={postcard}
          weather={weatherMap[profileRoom.id] ?? null}
          ownerOnline={owners.includes(profileRoom.id) && viewer?.roomId !== profileRoom.id}
          social={social}
          onFollowing={(ids) => setSocial((s) => (s ? { ...s, following: ids } : s))}
          myVote={votes[profileRoom.id] ?? 0}
          onVote={(v) => vote(profileRoom.id, v)}
          onClose={closeProfile}
          onVisit={(slug) => {
            const r = bySlug.get(slug);
            if (!r) return;
            setProfile(null);
            flyTo(r.id);
            window.history.replaceState({}, "", "/");
          }}
          preview={Boolean(preview)}
        />
      )}

      {searchOpen && (
        <SearchPalette
          rooms={rooms}
          onClose={() => setSearchOpen(false)}
          onPick={(id) => {
            setSearchOpen(false);
            setProfile(null);
            flyTo(id);
          }}
          onTour={() => {
            setSearchOpen(false);
            setTour({ i: 0 });
          }}
          onLantern={(need, ids) => {
            setSearchOpen(false);
            setProfile(null);
            setTour(null);
            setFirstPerson(false);
            setLantern((l) => ({ need, ids, n: (l?.n ?? 0) + 1 }));
            toOverview();
            fx.emit({ type: "did", what: "lantern" });
          }}
        />
      )}
    </div>
  );
}

function CharacterPicker({ current, name, onPick, onClose, first }: { current: string; name: string; onPick: (a: string, n: string) => void; onClose: () => void; first: boolean }) {
  const [sel, setSel] = useState(current);
  const [n, setN] = useState(name);
  return (
    <div className="picker-wrap" role="dialog" aria-modal="true" aria-label="Choose your character">
      <form
        className="picker"
        onSubmit={(e) => {
          e.preventDefault();
          onPick(sel, n);
        }}
      >
        {first && <span className="picker-step">Before you land</span>}
        <h2>{first ? "Who's visiting?" : "Change your character"}</h2>
        <p>Pick someone to walk the islands as, and tell us what to call you. Other visitors see both.</p>
        <div className="picker-grid" role="radiogroup" aria-label="Characters">
          {AVATARS.map((a) => (
            <button type="button" key={a} role="radio" aria-checked={sel === a} className={sel === a ? "on" : ""} onClick={() => setSel(a)} aria-label={a.replace("-", " ")}>
              <img src={`/assets/chars/previews/${a}.png`} alt="" />
            </button>
          ))}
        </div>
        <label className="picker-name">
          <span>Your name{first ? "" : " (optional)"}</span>
          <input value={n} onChange={(e) => setN(e.target.value)} maxLength={24} placeholder="e.g. Sam from Lisbon" required={first} autoFocus={first} />
        </label>
        <div className="picker-actions">
          {!first && (
            <button type="button" className="ghost" onClick={onClose}>
              Cancel
            </button>
          )}
          <button className="lit" disabled={first && !n.trim()}>
            {first ? "Begin the journey" : "Save character"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** what changed between two drafts, told as the steps the island builds in */
function buildSteps(prev: PublicRoom | null, spec: PublicRoom["spec"], profile: PublicRoom["profile"], hasImage: boolean): string[] {
  const out = ["Your agent saved a new draft. Building it now."];
  const was = prev?.spec ?? null;
  if (hasImage && !spec) return [...out, "Hanging your uploaded picture on the island.", "Done. Take a walk around it."];
  if (spec) {
    if (!was || was.floor.pattern !== spec.floor.pattern || was.floor.tone !== spec.floor.tone) out.push(`Laying a ${spec.floor.pattern.replace(/-/g, " ")} floor.`);
    if (!was || was.walls.back !== spec.walls.back || was.walls.tone !== spec.walls.tone) out.push(`Raising the ${spec.walls.back.replace(/-/g, " ")} walls${spec.walls.window ? " with a window" : ""}.`);
    const names = (ps: { kind: string }[]) => ps.map((p) => p.kind);
    const now = names(spec.props);
    const then = was ? names(was.props) : [];
    const added = now.filter((k) => { const i = then.indexOf(k); if (i >= 0) { then.splice(i, 1); return false; } return true; });
    if (added.length) out.push(`Placing ${added.length === 1 ? "a" : added.length} ${[...new Set(added)].slice(0, 4).map((k) => k.replace(/[-_]/g, " ")).join(", ")}.`);
    if (then.length) out.push(`Clearing away ${then.length} old ${then.length === 1 ? "piece" : "pieces"}.`);
    if (spec.sign && (!was?.sign || was.sign.text !== spec.sign.text)) out.push(`Painting the sign: "${spec.sign.text}".`);
    if (!was || was.accent !== spec.accent) out.push("Picking up your brand colour on the trims.");
  }
  if (!prev || prev.profile.tagline !== profile.tagline || prev.profile.story !== profile.story) out.push(`Writing the profile for ${profile.name}.`);
  out.push("Done. Take a walk around it.");
  return out;
}
