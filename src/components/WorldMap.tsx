"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { PublicRoom } from "@/lib/rooms";
import { RoomGraphic, HIT_POLY } from "./RoomGraphic";
import { Sketch, SketchDefs } from "./Sketch";
import { drawPlaza } from "@/lib/art/plaza";
import { cellToWorld, tileCenter, LEVEL, TILE_H, TILE_W, P } from "@/lib/art/iso";
import { ProfilePanel } from "./ProfilePanel";
import { SearchPalette } from "./SearchPalette";

export type Viewer = { username: string; displayName: string | null; isAdmin: boolean; isMember: boolean } | null;

type Props = {
  rooms: PublicRoom[];
  trails: { a: string; b: string; count: number }[];
  viewer: Viewer;
  myVotes: Record<string, number>;
  initialSlug?: string | null;
  preview?: { roomId: string; banner: string } | null;
};

type Cam = { x: number; y: number; k: number };
const PLAZA_CELLS = new Set(["0,0", "1,0", "0,1", "1,1"]);
const PLAZA_CENTER: [number, number] = [0, TILE_H];
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function visitorId() {
  let id = localStorage.getItem("vt_visitor");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("vt_visitor", id);
  }
  return id;
}

export default function WorldMap({ rooms: initialRooms, trails, viewer, myVotes: initialVotes, initialSlug, preview }: Props) {
  const [rooms, setRooms] = useState(initialRooms);
  const [votes, setVotes] = useState(initialVotes);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<Cam>({ x: PLAZA_CENTER[0], y: PLAZA_CENTER[1] - 30, k: 1 });
  const [hover, setHover] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [profile, setProfile] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [online, setOnline] = useState<number | null>(null);
  const [tour, setTour] = useState<{ i: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const svgRef = useRef<SVGSVGElement>(null);
  const camRef = useRef(cam);
  camRef.current = cam;
  const anim = useRef<number | null>(null);
  const lastRoom = useRef<string | null>(null);

  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const bySlug = useMemo(() => new Map(rooms.map((r) => [r.slug, r])), [rooms]);
  const plaza = useMemo(() => drawPlaza(), []);
  const firstBatch = useMemo(() => Math.min(...rooms.map((r) => (r.approvedAt ? Date.parse(r.approvedAt) : Infinity))), [rooms]);

  /* ---------- sizing ---------- */
  useEffect(() => {
    const el = svgRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fitK = useCallback(() => {
    // fit the current neighbourhood comfortably
    const xs = rooms.map((r) => cellToWorld(r.gx, r.gy)[0]);
    const ys = rooms.map((r) => cellToWorld(r.gx, r.gy)[1]);
    const minX = Math.min(-TILE_W, ...xs) - TILE_W / 2;
    const maxX = Math.max(TILE_W, ...xs) + TILE_W / 2;
    const minY = Math.min(0, ...ys) - 120;
    const maxY = Math.max(TILE_H * 2, ...ys) + TILE_H + 40;
    // on a phone, crop the outer plots a little so the rooms stay legible
    const k = Math.min(size.w / (maxX - minX), (size.h - 140) / (maxY - minY)) * (size.w < 600 ? 1.3 : 1);
    return { k: Math.max(0.22, Math.min(1.25, k * 0.94)), cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }, [rooms, size]);

  const flyTo = useCallback((target: Cam, ms = 700) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    if (reduceMotion()) {
      setCam(target);
      return;
    }
    const from = { ...camRef.current };
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      const e = ease(p);
      setCam({ x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, k: from.k + (target.k - from.k) * e });
      if (p < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, []);

  const roomZoom = useCallback(() => Math.min(3, Math.max(1.6, Math.min(size.w / 340, size.h / 300))), [size]);

  const enterRoom = useCallback(
    (id: string, opts: { instant?: boolean } = {}) => {
      const r = byId.get(id);
      if (!r) return;
      const [x, y] = tileCenter(r.gx, r.gy);
      const lift = towerLift(r.net);
      const k = roomZoom();
      // on phones the room card sits at the bottom, so frame the room higher up
      const target = { x, y: y - 26 - lift + (size.w < 720 ? 120 / k : 0), k };
      if (opts.instant) setCam(target);
      else flyTo(target);
      setFocus(id);
      if (lastRoom.current && lastRoom.current !== id && !preview) {
        fetch("/api/visit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: lastRoom.current, to: id }) }).catch(() => {});
      }
      lastRoom.current = id;
    },
    [byId, flyTo, roomZoom, preview, size.w],
  );

  const leaveRoom = useCallback(() => {
    setFocus(null);
    setProfile(null);
    const f = fitK();
    flyTo({ x: f.cx, y: f.cy, k: f.k });
  }, [fitK, flyTo]);

  const openProfile = useCallback(
    (slug: string) => {
      setProfile(slug);
      if (!preview) window.history.pushState({ slug }, "", `/p/${slug}`);
    },
    [preview],
  );

  const closeProfile = useCallback(() => {
    setProfile(null);
    if (!preview) window.history.replaceState({}, "", "/");
  }, [preview]);

  /* ---------- first frame ---------- */
  useEffect(() => {
    if (!size.w) return;
    if (ready) return;
    const f = fitK();
    const start = initialSlug ? bySlug.get(initialSlug) : preview ? byId.get(preview.roomId) : null;
    if (start) {
      enterRoom(start.id, { instant: true });
      if (initialSlug) setProfile(initialSlug);
    } else {
      setCam({ x: f.cx, y: f.cy, k: f.k });
    }
    setReady(true);
  }, [size, ready, fitK, initialSlug, bySlug, byId, preview, enterRoom]);

  useEffect(() => {
    const onPop = () => {
      const m = location.pathname.match(/^\/p\/([^/]+)/);
      if (m) {
        const r = bySlug.get(m[1]);
        if (r) {
          enterRoom(r.id);
          setProfile(r.slug);
        }
      } else setProfile(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [bySlug, enterRoom]);

  /* ---------- presence ---------- */
  useEffect(() => {
    if (preview) return;
    let stop = false;
    const beat = async () => {
      try {
        const res = await fetch("/api/presence", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ visitor: visitorId(), room: focus }),
        });
        const j = await res.json();
        if (!stop) setOnline(j.online);
      } catch {}
    };
    beat();
    const t = setInterval(beat, 20000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [focus, preview]);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest("input, textarea");
      if (e.key === "Escape") {
        if (searchOpen) setSearchOpen(false);
        else if (profile) closeProfile();
        else if (tour) setTour(null);
        else if (focus) leaveRoom();
      }
      if (typing) return;
      if (e.key === "/" || (e.key === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "+" || e.key === "=") zoomBy(1.25);
      if (e.key === "-") zoomBy(0.8);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ---------- guided tour ---------- */
  const tourOrder = useMemo(() => {
    return [...rooms].sort((a, b) => Math.atan2(a.gy - 0.5, a.gx - 0.5) - Math.atan2(b.gy - 0.5, b.gx - 0.5));
  }, [rooms]);
  useEffect(() => {
    if (!tour) return;
    const r = tourOrder[tour.i % tourOrder.length];
    enterRoom(r.id);
    const t = setTimeout(() => {
      if (tour.i + 1 >= tourOrder.length) {
        setTour(null);
        leaveRoom();
      } else setTour({ i: tour.i + 1 });
    }, 4200);
    return () => clearTimeout(t);
  }, [tour, tourOrder, enterRoom, leaveRoom]);

  /* ---------- pan & zoom ---------- */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; pinch?: number; startK?: number; downRoom?: string | null }>({ moved: 0 });

  function zoomAt(sx: number, sy: number, factor: number) {
    if (anim.current) cancelAnimationFrame(anim.current);
    setCam((c) => {
      const k = Math.max(0.2, Math.min(4, c.k * factor));
      const wx = (sx - size.w / 2) / c.k + c.x;
      const wy = (sy - size.h / 2) / c.k + c.y;
      return { k, x: wx - (sx - size.w / 2) / k, y: wy - (sy - size.h / 2) / k };
    });
  }
  function zoomBy(f: number) {
    zoomAt(size.w / 2, size.h / 2, f);
  }

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  const onPointerDown = (e: React.PointerEvent) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      const roomEl = (e.target as Element).closest("[data-room]");
      gesture.current = { moved: 0, downRoom: roomEl?.getAttribute("data-room") ?? null };
      if (gesture.current.downRoom) setPressed(gesture.current.downRoom);
    }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      gesture.current.startK = camRef.current.k;
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size === 2 && gesture.current.pinch) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = svgRef.current!.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - rect.left;
      const my = (a.y + b.y) / 2 - rect.top;
      const targetK = Math.max(0.3, Math.min(4, (gesture.current.startK ?? 1) * (d / gesture.current.pinch)));
      zoomAt(mx, my, targetK / camRef.current.k);
      gesture.current.moved += 10;
      return;
    }
    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    if (gesture.current.moved > 6) setPressed(null);
    setCam((c) => ({ ...c, x: c.x - dx / c.k, y: c.y - dy / c.k }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current.pinch = undefined;
    const g = gesture.current;
    setPressed(null);
    if (pointers.current.size > 0 || g.moved > 6) return;
    const target = e.target as Element;
    const plot = target.closest("[data-plot]");
    if (plot) {
      window.location.href = "/studio";
      return;
    }
    const roomId = g.downRoom;
    if (!roomId) return;
    if (tour) setTour(null);
    if (focus === roomId && target.closest(".mainframe")) {
      const r = byId.get(roomId);
      if (r) openProfile(r.slug);
      return;
    }
    if (focus !== roomId) enterRoom(roomId);
  };

  /* ---------- votes ---------- */
  async function vote(roomId: string, value: -1 | 1) {
    if (!viewer) {
      setToast("Sign in as a member to vote.");
      return;
    }
    const cur = votes[roomId] ?? 0;
    const next = cur === value ? 0 : value;
    const res = await fetch("/api/votes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, value: next }) });
    const j = await res.json();
    if (!res.ok) {
      setToast(j.error ?? "Your vote did not count. Try again.");
      return;
    }
    setVotes((v) => ({ ...v, [roomId]: next }));
    const before = byId.get(roomId);
    setRooms((rs) => rs.map((r) => (r.id === roomId ? { ...r, net: j.net } : r)));
    if (before) {
      const tilesBefore = towerTiles(before.net);
      const tilesAfter = towerTiles(j.net);
      if (tilesAfter > tilesBefore) setToast(`${j.net} net votes, ${tilesAfter} tiles high. ${before.profile.name} just grew.`);
      else if (tilesAfter < tilesBefore) setToast(`${j.net} net votes. ${before.profile.name} is ${tilesAfter} ${tilesAfter === 1 ? "tile" : "tiles"} high again.`);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------- derived scene ---------- */
  const occupied = useMemo(() => {
    const s = new Set(PLAZA_CELLS);
    rooms.forEach((r) => s.add(`${r.gx},${r.gy}`));
    return s;
  }, [rooms]);
  const plots = useMemo(() => {
    const out = new Map<string, [number, number]>();
    for (const k of occupied) {
      const [x, y] = k.split(",").map(Number);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nk = `${x + dx},${y + dy}`;
        if (!occupied.has(nk)) out.set(nk, [x + dx, y + dy]);
      }
    }
    return [...out.values()];
  }, [occupied]);

  const scene = useMemo(() => {
    type Item = { d: number; key: string; kind: "room" | "plaza" | "plot"; room?: PublicRoom; cell?: [number, number] };
    const items: Item[] = rooms.map((r) => ({ d: r.gx + r.gy + 0.001 * r.gx, key: r.id, kind: "room" as const, room: r }));
    items.push({ d: 1, key: "plaza", kind: "plaza" });
    return items.sort((a, b) => a.d - b.d);
  }, [rooms]);

  const trailPaths = useMemo(() => {
    return trails
      .map((t) => {
        const a = byId.get(t.a);
        const b = byId.get(t.b);
        if (!a || !b) return null;
        const [ax, ay] = tileCenter(a.gx, a.gy);
        const [bx, by] = tileCenter(b.gx, b.gy);
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2 - Math.hypot(ax - bx, ay - by) * 0.18;
        return { id: `${t.a}-${t.b}`, d: `M${ax},${ay} Q${mx},${my} ${bx},${by}`, count: t.count };
      })
      .filter(Boolean) as { id: string; d: string; count: number }[];
  }, [trails, byId]);

  const walkerCount = Math.max(4, Math.min(14, (online ?? 1) + 3));
  const walkers = useMemo(() => {
    // wanderers circle the plaza and stroll the busiest trails
    const routes = [
      `M${P(1.2, 1.2)[0]},${P(1.2, 1.2)[1]} L${P(6.8, 1.2)[0]},${P(6.8, 1.2)[1]} L${P(6.8, 6.8)[0]},${P(6.8, 6.8)[1]} L${P(1.2, 6.8)[0]},${P(1.2, 6.8)[1]} Z`,
      ...trailPaths.sort((a, b) => b.count - a.count).map((t) => t.d),
    ];
    return Array.from({ length: walkerCount }, (_, i) => ({ id: i, d: routes[i % routes.length], dur: 18 + ((i * 7) % 13), delay: -i * 3.1 }));
  }, [walkerCount, trailPaths]);

  const focusRoom = focus ? byId.get(focus) : null;
  const profileRoom = profile ? bySlug.get(profile) : null;
  const beacons = rooms.filter((r) => r.beacon);
  const transform = `translate(${size.w / 2},${size.h / 2}) scale(${cam.k}) translate(${-cam.x},${-cam.y})`;

  return (
    <div className={`world${focus ? " is-focused" : ""}${profile ? " has-profile" : ""}`} data-ready={ready}>
      <svg
        ref={svgRef}
        className="world-svg"
        width={size.w}
        height={size.h}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="application"
        aria-label="Vibe Tribe world map. Drag to pan, scroll or pinch to zoom."
      >
        <SketchDefs />
        <defs>
          <linearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#F4B860" stopOpacity="0.55" />
            <stop offset="0.6" stopColor="#F4B860" stopOpacity="0.12" />
            <stop offset="1" stopColor="#F4B860" stopOpacity="0" />
          </linearGradient>
          <pattern id="grain" width="180" height="180" patternUnits="userSpaceOnUse">
            <filter id="noise">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
              <feColorMatrix values="0 0 0 0 0.93  0 0 0 0 0.9  0 0 0 0 0.84  0 0 0 0.05 0" />
            </filter>
            <rect width="180" height="180" filter="url(#noise)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grain)" className="grain" />
        {mounted && (
        <g transform={transform}>
          {/* open plots: where the next rooms can land */}
          <g className="plots">
            {plots.map(([gx, gy]) => {
              const [x, y] = cellToWorld(gx, gy);
              return (
                <g key={`${gx},${gy}`} transform={`translate(${x},${y})`} data-plot={`${gx},${gy}`} className="plot">
                  <polygon points={[P(0.25, 0.25), P(3.75, 0.25), P(3.75, 3.75), P(0.25, 3.75)].map((p) => p.join(",")).join(" ")} />
                  <text x={0} y={TILE_H / 2 + 4} textAnchor="middle">
                    Open plot
                  </text>
                </g>
              );
            })}
          </g>

          {/* desire paths worn in by visitors walking between rooms */}
          <g className="trails" aria-hidden>
            {trailPaths.map((t) => (
              <path key={t.id} d={t.d} strokeWidth={Math.min(3.2, 0.8 + t.count * 0.25)} opacity={Math.min(0.55, 0.14 + t.count * 0.04)} />
            ))}
          </g>

          {scene.map((it) => {
            if (it.kind === "plaza")
              return (
                <g key="plaza" className="plaza" transform={`translate(0,0)`}>
                  <Sketch shapes={plaza} seed={42} />
                </g>
              );
            const r = it.room!;
            const [x, y] = cellToWorld(r.gx, r.gy);
            const lift = towerLift(r.net);
            const isHover = hover === r.id || pressed === r.id;
            const dim = focus && focus !== r.id;
            const isNew = r.approvedAt && Date.parse(r.approvedAt) > firstBatch + 3600_000 && Date.now() - Date.parse(r.approvedAt) < 7 * 864e5;
            const isPreview = preview?.roomId === r.id;
            return (
              <g
                key={r.id}
                data-room={r.id}
                className={`room${isHover ? " is-hover" : ""}${dim ? " is-dim" : ""}${focus === r.id ? " is-focus" : ""}${isPreview ? " is-preview" : ""}`}
                transform={`translate(${x},${y - lift})`}
                onPointerEnter={(e) => e.pointerType === "mouse" && setHover(r.id)}
                onPointerLeave={() => setHover((h) => (h === r.id ? null : h))}
                tabIndex={0}
                role="button"
                aria-label={`${r.profile.name}. ${r.profile.tagline}`}
                onKeyDown={(e) => {
                  if (e.key === "Enter") focus === r.id ? openProfile(r.slug) : enterRoom(r.id);
                }}
              >
                <g className="lift">
                  <polygon className="hit" points={HIT_POLY} />
                  <RoomGraphic spec={r.spec} imageUrl={r.hasImage ? `/api/rooms/image/${r.versionId}` : null} lift={lift} seed={r.versionId} accent={r.spec?.accent} />
                  {isNew && (
                    <g className="new-flag" transform={`translate(${P(4, 0)[0] - 8},${P(4, 0)[1] - 70})`}>
                      <line x1={0} y1={0} x2={0} y2={26} />
                      <path d="M0,0 L18,5 L0,10 Z" />
                    </g>
                  )}
                </g>
                {isHover && !focus && !profile && (
                  <g className="tag" transform={`translate(0,${-96})`}>
                    <text textAnchor="middle" y={0}>
                      {r.profile.name}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* launch beacons: light columns over rooms that announced something in the last 48 hours */}
          <g className="beacons" aria-hidden>
            {beacons.map((r) => {
              const [x, y] = tileCenter(r.gx, r.gy);
              const lift = towerLift(r.net);
              return (
                <g key={r.id} transform={`translate(${x},${y - lift})`} className="beacon">
                  <polygon points="-16,-40 16,-40 9,-640 -9,-640" fill="url(#beam)" />
                  <polygon points="-3,-40 3,-40 1.5,-620 -1.5,-620" fill="url(#beam)" className="beam-core" />
                </g>
              );
            })}
          </g>

          {walkers.length > 0 && (
            <g className="walkers" aria-hidden>
              {walkers.map((w) => (
                <g key={w.id} className="walker">
                  <circle r={2.4} cy={-11} />
                  <line x1={0} y1={-8.5} x2={0} y2={-2} />
                  <animateMotion dur={`${w.dur}s`} begin={`${w.delay}s`} repeatCount="indefinite" path={w.d} rotate="0" />
                </g>
              ))}
            </g>
          )}
        </g>
        )}
      </svg>

      {/* ---------- chrome ---------- */}
      <header className="chrome top">
        <div className="brand">
          <Link href="/" className="wordmark" onClick={(e) => { e.preventDefault(); leaveRoom(); }}>
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
              <path d="M4 20 V10 a7 7 0 0 1 14 0 V20 M8 20 V11 a3 3 0 0 1 6 0 V20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            Vibe Tribe
          </Link>
          {focusRoom ? (
            <button className="crumb" onClick={leaveRoom}>
              <span aria-hidden>‹</span> World map
            </button>
          ) : (
            <span className="count">
              {rooms.length} rooms open{online ? `, ${online} here now` : ""}
            </span>
          )}
        </div>
        <nav className="actions">
          <button className="ghost" onClick={() => setSearchOpen(true)}>
            Find a room <kbd>/</kbd>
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

      {preview && <div className="preview-banner">{preview.banner}</div>}

      {focusRoom && !profile && (
        <div className="room-hint" key={focusRoom.id}>
          <strong>{focusRoom.profile.name}</strong>
          <span>{focusRoom.profile.tagline}</span>
          <button className="lit small" onClick={() => openProfile(focusRoom.slug)}>
            Meet {focusRoom.profile.owner?.split(" ")[0] ?? focusRoom.profile.name}
          </button>
          <span className="hint-sub">or tap the glowing mainframe</span>
        </div>
      )}

      {!focus && beacons.length > 0 && (
        <div className="tonight">
          <span className="tonight-label">Lit tonight</span>
          {beacons.map((r) => (
            <button key={r.id} onClick={() => enterRoom(r.id)}>
              <b>{r.profile.name}</b> {r.beacon!.text}
            </button>
          ))}
        </div>
      )}

      <footer className="chrome bottom">
        <span className="hint">{tour ? `Tour: ${tour.i + 1} of ${tourOrder.length}` : "Drag to pan, scroll or pinch to zoom"}</span>
        <div className="zoom">
          {tour ? (
            <button onClick={() => setTour(null)}>Stop tour</button>
          ) : (
            <button onClick={() => setTour({ i: 0 })} className="hide-sm">
              Take the tour
            </button>
          )}
          <button aria-label="Zoom out" onClick={() => zoomBy(0.8)}>
            −
          </button>
          <button aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
            +
          </button>
        </div>
      </footer>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {profileRoom && (
        <ProfilePanel
          room={profileRoom}
          rooms={rooms}
          trails={trails}
          myVote={votes[profileRoom.id] ?? 0}
          onVote={(v) => vote(profileRoom.id, v)}
          onClose={closeProfile}
          onVisit={(slug) => {
            const r = bySlug.get(slug);
            if (!r) return;
            setProfile(null);
            enterRoom(r.id);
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
            enterRoom(id);
          }}
          onTour={() => {
            setSearchOpen(false);
            setTour({ i: 0 });
          }}
        />
      )}
    </div>
  );
}

export function towerTiles(net: number) {
  return 1 + Math.max(0, Math.floor(net / 10));
}
export function towerLift(net: number) {
  return (towerTiles(net) - 1) * LEVEL;
}
