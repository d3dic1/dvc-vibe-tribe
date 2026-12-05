"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicRoom } from "@/lib/rooms";
import { towerTiles } from "./world/layout";
import { sound } from "./world/audio";
import { atmo, fx } from "./world/fx";
import { weatherKind, type IslandWeather } from "@/lib/weather";

/**
 * Collectible trading cards, with the island's own render as the art. Higher islands are rarer.
 * Every card also remembers the moment it was collected: a night card, a rain card, a snow card when
 * it is really snowing where the owner lives, a launch-week card, a card with the whale in the sky.
 * The server numbers each one (the 7th card ever collected of that island), marks its edition (which
 * approved version of the island it shows) and carries the owner's signature once they sign it.
 */

export type Variant = "day" | "golden" | "night" | "rain" | "snow" | "storm" | "launch" | "rainbow" | "whale";
export const VARIANT_INFO: Record<Variant, { name: string; hint: string }> = {
  day: { name: "Daylight", hint: "any clear day" },
  golden: { name: "Golden hour", hint: "at sunrise or sunset" },
  night: { name: "Night", hint: "after dark" },
  rain: { name: "Rain", hint: "when it rains over the islands" },
  snow: { name: "Snow", hint: "when it's really snowing where the owner lives" },
  storm: { name: "Thunderstorm", hint: "during a real storm at the owner's" },
  launch: { name: "Launch week", hint: "in the week the owner launches something" },
  rainbow: { name: "Rainbow", hint: "just after a rainbow" },
  whale: { name: "Cloud whale", hint: "right after the cloud whale surfaces" },
};
export const VARIANTS = Object.keys(VARIANT_INFO) as Variant[];

/** what the server knows about a card */
export type CardFacts = {
  /** the card's own id on the server; older saved cards may not have one yet */
  id?: number;
  serial: number;
  edition: number;
  versionId: string | null;
  votes: number;
  signedAt: string | null;
  signedBy: string | null;
  signNote: string | null;
  /** its slot in your tribe, 1-5 */
  pin?: number | null;
};
/** a card as the server sends it */
export type ServerCard = CardFacts & { id: number; roomId: string; variant: Variant; at: string; art: string | null; pin: number | null };
export const factsOf = (c: ServerCard): CardFacts => ({ id: c.id, serial: c.serial, edition: c.edition, versionId: c.versionId, votes: c.votes, signedAt: c.signedAt, signedBy: c.signedBy, signNote: c.signNote, pin: c.pin });
export type CardEntry = { roomId: string; variant: Variant; art: string; at: string; facts?: CardFacts };
export type CardStore = Record<string, CardEntry>;
export const cardKey = (roomId: string, v: Variant) => `${roomId}|${v}`;

// sky moments the card can catch, remembered for a minute or two
const sky = { whale: 0, rainbow: 0 };
if (typeof window !== "undefined")
  fx.on((e) => {
    if (e.type === "whale-seen") sky.whale = Date.now();
    if (e.type === "rainbow") sky.rainbow = Date.now();
  });

/** the variant you would get by collecting this island right now */
export function variantNow(room: PublicRoom, wx?: IslandWeather | null): Variant {
  if (room.beacon) return "launch";
  if (Date.now() - sky.whale < 90_000) return "whale";
  if (Date.now() - sky.rainbow < 120_000) return "rainbow";
  const k = wx ? weatherKind(wx.code) : null;
  if (k === "snow") return "snow";
  if (k === "storm") return "storm";
  if (atmo.night > 0.6) return "night";
  if (atmo.rain > 0.5) return "rain";
  const h = atmo.hour;
  if ((h > 5.3 && h < 8) || (h > 17.3 && h < 19.6)) return "golden";
  return "day";
}

export function loadCards(): CardStore {
  try {
    const v = JSON.parse(localStorage.getItem("vt_cards") ?? "{}");
    if (!v || typeof v !== "object") return {};
    // older collections kept one card per island, keyed by the island alone
    const out: CardStore = {};
    for (const [k, e] of Object.entries(v as Record<string, Partial<CardEntry>>)) {
      if (!e || typeof e !== "object") continue;
      const roomId = e.roomId ?? k.split("|")[0];
      const variant = (e.variant && VARIANTS.includes(e.variant) ? e.variant : "day") as Variant;
      out[cardKey(roomId, variant)] = { roomId, variant, art: e.art ?? "", at: e.at ?? new Date().toISOString(), facts: e.facts };
    }
    return out;
  } catch {
    return {};
  }
}
/** cards of one island, in variant order */
export const cardsOf = (store: CardStore, roomId: string) => VARIANTS.flatMap((v) => (store[cardKey(roomId, v)] ? [store[cardKey(roomId, v)]] : []));

export function visitor() {
  let id = localStorage.getItem("vt_visitor");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("vt_visitor", id);
  }
  return id;
}

/** record the card on the server, which numbers it; works offline too, just without the facts */
export async function registerCard(roomId: string, variant: Variant, art?: string | null): Promise<CardFacts | undefined> {
  const res = await fetch("/api/cards", {
    method: "POST",
    headers: { "content-type": "application/json" },
    // the art goes with it, so the card keeps its picture if it's ever traded
    body: JSON.stringify({ roomId, variant, visitor: visitor(), name: localStorage.getItem("vt_name"), art: art?.startsWith("data:") ? art : undefined }),
  }).catch(() => null);
  if (!res?.ok) return undefined;
  const j = await res.json().catch(() => null);
  return j?.card ? factsOf(j.card) : undefined;
}

/**
 * Brings the collection in line with the server: fresh serials, signatures and tribe pins, cards that
 * came in by trade (with their own art), and cards traded away gone. Cards saved before the server
 * kept them are sent up once, so they can be pinned and traded too.
 */
export async function refreshCards(): Promise<CardStore> {
  const store = loadCards();
  const get = async () => {
    const res = await fetch(`/api/cards?visitor=${encodeURIComponent(visitor())}`).catch(() => null);
    if (!res?.ok) return null;
    return ((await res.json().catch(() => null)) as { cards?: ServerCard[] } | null)?.cards ?? null;
  };
  let cards = await get();
  if (!cards) return store;
  const known = new Set(cards.map((c) => cardKey(c.roomId, c.variant)));
  const unsent = Object.entries(store).filter(([k, e]) => !known.has(k) && !e.facts?.id);
  if (unsent.length) {
    for (const [, e] of unsent.slice(0, 20)) await registerCard(e.roomId, e.variant, e.art);
    cards = (await get()) ?? cards;
  }
  const next: CardStore = {};
  for (const c of cards) {
    const k = cardKey(c.roomId, c.variant);
    const mine = store[k];
    // a card we had before keeps its local art; one that arrived by trade uses the art it travelled with
    next[k] = { roomId: c.roomId, variant: c.variant, art: mine?.facts?.id === c.id && mine.art ? mine.art : (c.art ?? mine?.art ?? ""), at: mine?.at ?? c.at, facts: factsOf(c) };
  }
  // anything left that the server never saw (offline) stays
  for (const [k, e] of Object.entries(store)) if (!next[k] && !e.facts?.id) next[k] = e;
  saveCards(next);
  return next;
}

/** pin a card to your tribe, or take it off; returns the error to show, if any */
export async function pinCard(id: number, pin: boolean): Promise<string | null> {
  const res = await fetch("/api/tribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: visitor(), id, pin }) }).catch(() => null);
  if (!res) return "You're offline. Try again in a moment.";
  if (res.ok) return null;
  return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "That didn't work. Try again.";
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
export function saveCards(c: CardStore) {
  try {
    localStorage.setItem("vt_cards", JSON.stringify(c));
  } catch {
    // storage full: keep the newest half
    const keep = Object.fromEntries(Object.entries(c).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 6));
    localStorage.setItem("vt_cards", JSON.stringify(keep));
  }
}

/** shrink a snapshot so a dozen cards fit in local storage */
export async function cardArt(src: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
  // crop to the card window (5:4), centred a little high where the island sits
  const W = 420,
    H = 336;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight) * 1.25;
  const dw = img.naturalWidth * s,
    dh = img.naturalHeight * s;
  g.drawImage(img, (W - dw) / 2, (H - dh) * 0.42, dw, dh);
  return c.toDataURL("image/jpeg", 0.8);
}

export type Rarity = { name: string; level: 0 | 1 | 2 | 3 };
export function rarity(r: PublicRoom): Rarity {
  if (r.beacon) return { name: "Launch edition", level: 3 };
  const t = towerTiles(r.net);
  if (t >= 3) return { name: "Legendary", level: 3 };
  if (t === 2) return { name: "Rare", level: 2 };
  if (r.net > 0) return { name: "Uncommon", level: 1 };
  return { name: "Common", level: 0 };
}

export function cardNumber(r: PublicRoom, rooms: PublicRoom[]) {
  const order = [...rooms].sort((a, b) => (a.approvedAt ?? "").localeCompare(b.approvedAt ?? "") || a.id.localeCompare(b.id));
  return order.findIndex((x) => x.id === r.id) + 1;
}

export function Card({ room, rooms, art, small, variant = "day", facts }: { room: PublicRoom; rooms: PublicRoom[]; art: string | null; small?: boolean; variant?: Variant; facts?: CardFacts }) {
  const ref = useRef<HTMLDivElement>(null);
  const rr = rarity(room);
  const tiles = towerTiles(room.net);
  const p = room.profile;
  const n = cardNumber(room, rooms);
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || small) return;
    const b = el.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width;
    const y = (e.clientY - b.top) / b.height;
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
    el.style.setProperty("--rx", `${(0.5 - y) * 18}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 22}deg`);
    el.style.setProperty("--hyp", `${Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2)}`);
  };
  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--hyp", "0");
  };
  return (
    <div
      ref={ref}
      className={`tcard r${rr.level} v-${variant}${small ? " small" : ""}`}
      style={{ ["--accent" as string]: room.spec?.accent ?? "#FFB547" }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <div className="tcard-inner">
        <header>
          <b>{p.name}</b>
          <span className="pips" aria-label={`${tiles} ${tiles === 1 ? "tier" : "tiers"}`}>
            {Array.from({ length: Math.min(5, tiles) }, (_, i) => (
              <i key={i} />
            ))}
          </span>
        </header>
        <div className="tcard-art">
          {art ? <img src={art} alt="" /> : <span />}
          {variant !== "day" && <span className="tcard-variant">{VARIANT_INFO[variant].name}</span>}
          {facts?.versionId && facts.versionId !== room.versionId && <span className="tcard-retired">Retired edition</span>}
          {facts?.signedAt && (
            <span className="tcard-sign" aria-label={`Signed by ${facts.signedBy ?? "the owner"}`}>
              {facts.signNote && <i>{facts.signNote}</i>}
              {facts.signedBy ?? "the owner"}
            </span>
          )}
        </div>
        <p className="tcard-type">{[p.category, p.country ?? p.location].filter(Boolean).join(", ")}</p>
        {!small && (
          <>
            <p className="tcard-text">{p.tagline}</p>
            <div className="tcard-stats">
              <span>
                <b>{room.net}</b> votes
              </span>
              <span>
                <b>{tiles}</b> {tiles === 1 ? "tier" : "tiers"}
              </span>
              {p.stat && (
                <span>
                  <b>{p.stat.value}</b> {p.stat.label}
                </span>
              )}
            </div>
            {p.card?.move && (
              <p className="tcard-move">
                <b>{p.card.move.name}</b> {p.card.move.text}
              </p>
            )}
            {p.card?.flavour && <p className="tcard-flavour">{p.card.flavour}</p>}
          </>
        )}
        <footer>
          <span>{facts ? `No. ${facts.serial}, ${ordinal(facts.edition)} edition` : (p.owner ?? "Vibe Tribe")}</span>
          <span>
            {rr.name}, #{String(n).padStart(2, "0")} of {rooms.length}
          </span>
        </footer>
        {facts && !small && <p className="tcard-born">Collected at {facts.votes} {facts.votes === 1 ? "vote" : "votes"}</p>}
      </div>
      <div className="tcard-foil" aria-hidden />
      <div className="tcard-shine" aria-hidden />
    </div>
  );
}

/* ---------- the same card drawn to a canvas, for saving and sharing ---------- */

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, lh: number, max: number) {
  const words = text.split(" ");
  let line = "";
  let n = 0;
  for (const word of words) {
    const t = line ? `${line} ${word}` : word;
    if (g.measureText(t).width > w && line) {
      g.fillText(n === max - 1 ? line + "…" : line, x, y + n * lh);
      n++;
      line = word;
      if (n >= max) return;
    } else line = t;
  }
  if (line && n < max) g.fillText(line, x, y + n * lh);
}

export async function cardPng(room: PublicRoom, rooms: PublicRoom[], art: string | null, variant: Variant = "day", facts?: CardFacts): Promise<Blob | null> {
  const W = 750,
    H = 1050;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const accent = room.spec?.accent ?? "#FFB547";
  const ink = "#2D2346";
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "sans-serif";
  const body = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif";
  const rr = rarity(room);
  const p = room.profile;
  const tiles = towerTiles(room.net);
  // frame
  g.fillStyle = ink;
  g.beginPath();
  g.roundRect(0, 0, W, H, 44);
  g.fill();
  g.fillStyle = accent;
  g.beginPath();
  g.roundRect(14, 14, W - 28, H - 28, 34);
  g.fill();
  if (rr.level >= 2) {
    const foil = g.createLinearGradient(0, 0, W, H);
    ["#ffd1e6", "#c7f4ff", "#fff3b0", "#d9c8ff", "#c2ffe2"].forEach((col, i, a) => foil.addColorStop(i / (a.length - 1), col));
    g.globalAlpha = 0.55;
    g.fillStyle = foil;
    g.fill();
    g.globalAlpha = 1;
  }
  g.fillStyle = "#FFFBF3";
  g.beginPath();
  g.roundRect(34, 34, W - 68, H - 68, 24);
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 4;
  g.stroke();
  // name and tier pips
  g.fillStyle = ink;
  g.font = `800 54px ${font}`;
  g.textBaseline = "middle";
  g.fillText(p.name.slice(0, 22), 64, 92, W - 230);
  for (let i = 0; i < Math.min(5, tiles); i++) {
    const x = W - 76 - i * 34;
    g.save();
    g.translate(x, 92);
    g.rotate(Math.PI / 4);
    g.fillStyle = accent;
    g.fillRect(-11, -11, 22, 22);
    g.strokeStyle = ink;
    g.lineWidth = 3;
    g.strokeRect(-11, -11, 22, 22);
    g.restore();
  }
  // art
  const ax = 58,
    ay = 140,
    aw = W - 116,
    ah = Math.round(aw * 0.8);
  g.save();
  g.beginPath();
  g.roundRect(ax, ay, aw, ah, 16);
  g.clip();
  g.fillStyle = "#cfd7f7";
  g.fillRect(ax, ay, aw, ah);
  if (art) {
    const img = await new Promise<HTMLImageElement | null>((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = art;
    });
    if (img) g.drawImage(img, ax, ay, aw, ah);
  }
  g.restore();
  g.strokeStyle = ink;
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(ax, ay, aw, ah, 16);
  g.stroke();
  // the moment it was collected, and the owner's signature
  if (variant !== "day") {
    g.font = `700 26px ${body}`;
    const label = VARIANT_INFO[variant].name;
    const w = g.measureText(label).width + 32;
    g.fillStyle = ink;
    g.beginPath();
    g.roundRect(ax + 16, ay + 16, w, 44, 22);
    g.fill();
    g.fillStyle = "#FFFBF3";
    g.textBaseline = "middle";
    g.fillText(label, ax + 32, ay + 39);
  }
  if (facts?.signedAt) {
    g.save();
    g.translate(ax + aw - 40, ay + ah - 40);
    g.rotate(-0.12);
    g.textAlign = "right";
    g.fillStyle = "#B8860B";
    g.font = `italic 700 40px ${font}`;
    g.fillText(facts.signedBy ?? "Signed", 0, 0);
    if (facts.signNote) {
      g.font = `italic 500 24px ${font}`;
      g.fillText(facts.signNote, 0, -44);
    }
    g.restore();
  }
  // type line
  let y = ay + ah + 44;
  g.fillStyle = ink;
  g.font = `700 28px ${body}`;
  g.fillText([p.category, p.country ?? p.location].filter(Boolean).join(", ").slice(0, 44), 64, y);
  g.strokeStyle = "rgba(45,35,70,0.25)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(64, y + 26);
  g.lineTo(W - 64, y + 26);
  g.stroke();
  // text
  y += 70;
  g.font = `500 30px ${body}`;
  g.fillStyle = "rgba(45,35,70,0.85)";
  wrap(g, p.tagline, 64, y, W - 128, 40, 2);
  // stats
  y += 100;
  const stats = [`${room.net} votes`, `${tiles} ${tiles === 1 ? "tier" : "tiers"}`];
  if (p.stat) stats.push(`${p.stat.value} ${p.stat.label}`.slice(0, 24));
  let sx = 64;
  g.font = `700 26px ${body}`;
  for (const st of stats) {
    const w = g.measureText(st).width + 36;
    g.fillStyle = "#fff";
    g.beginPath();
    g.roundRect(sx, y - 24, w, 48, 24);
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = ink;
    g.fillText(st, sx + 18, y + 1);
    sx += w + 12;
  }
  // footer
  g.font = `600 24px ${body}`;
  g.fillStyle = "rgba(45,35,70,0.7)";
  g.fillText(facts ? `No. ${facts.serial}, ${ordinal(facts.edition)} edition` : (p.owner ?? "Vibe Tribe").slice(0, 26), 64, H - 74);
  g.textAlign = "right";
  g.fillText(`${rr.name}, #${String(cardNumber(room, rooms)).padStart(2, "0")} of ${rooms.length}`, W - 64, H - 74);
  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

/* ---------- the reveal: the card flips over from its back ---------- */

export function CardReveal({
  room,
  rooms,
  art,
  isNew,
  onClose,
  variant = "day",
  facts,
  onPin,
}: {
  room: PublicRoom;
  rooms: PublicRoom[];
  art: string | null;
  isNew: boolean;
  onClose: () => void;
  variant?: Variant;
  facts?: CardFacts;
  /** from the passport: pin the card to your tribe or take it off; resolves to an error to show, or null */
  onPin?: (pin: boolean) => Promise<string | null>;
}) {
  const [flipped, setFlipped] = useState(!isNew);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!isNew) return;
    sound.play("whoosh", 0.4);
    const t = setTimeout(() => {
      setFlipped(true);
      sound.play("flip", 0.8);
      if (rarity(room).level >= 2) setTimeout(() => sound.play("grow", 0.6), 350);
    }, 650);
    return () => clearTimeout(t);
  }, [isNew, room]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);

  async function save() {
    setBusy(true);
    const blob = await cardPng(room, rooms, art, variant, facts);
    setBusy(false);
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `vibe-tribe-card-${room.slug}-${variant}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    sound.play("confirm", 0.5);
  }
  async function share() {
    const url = `${location.origin}/p/${room.slug}`;
    setBusy(true);
    const blob = await cardPng(room, rooms, art, variant, facts);
    setBusy(false);
    const file = blob ? new File([blob], `vibe-tribe-card-${room.slug}.png`, { type: "image/png" }) : null;
    const data: ShareData = { title: `${room.profile.name} on Vibe Tribe`, text: room.profile.tagline, url };
    try {
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ ...data, files: [file] });
      else if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied. Paste it anywhere to share their island.");
      }
    } catch {
      // the share sheet was closed
    }
  }

  const rr = rarity(room);
  return (
    <div className="card-wrap" role="dialog" aria-modal="true" aria-label={`${room.profile.name} trading card`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card-stage">
        <div className={`card-flip${flipped ? " is-flipped" : ""}`}>
          <div className="card-back" aria-hidden>
            <svg viewBox="0 0 26 26" width="88" height="88">
              <path d="M3 13 h20 l-4 5 l-6 6 l-6 -6 z" fill="currentColor" opacity=".3" />
              <path d="M7 13 V9 a6 6 0 0 1 12 0 V13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M3 13 h20" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            <b>Vibe Tribe</b>
          </div>
          <div className="card-front">
            <Card room={room} rooms={rooms} art={art} variant={variant} facts={facts} />
          </div>
        </div>
        <div className={`card-caption${flipped ? " show" : ""}`}>
          <p>
            {isNew ? (
              <>
                <b>
                  {variant === "day" ? rr.name : `${VARIANT_INFO[variant].name} ${rr.name.toLowerCase()}`} card collected
                  {facts ? `, No. ${facts.serial}` : ""}.
                </b>{" "}
                {facts?.serial === 1 ? "You're the very first to collect this island. " : ""}It&apos;s in your passport.
              </>
            ) : (
              <>
                <b>
                  {variant === "day" ? rr.name : `${VARIANT_INFO[variant].name} ${rr.name.toLowerCase()}`} card
                </b>
                {facts?.signedAt ? `, signed by ${facts.signedBy ?? "the owner"}` : ""}
              </>
            )}
          </p>
          <div className="picker-actions">
            <button className="ghost" onClick={onClose}>
              Close
            </button>
            {onPin && facts?.id != null && (
              <button
                className={facts.pin ? "ghost" : "ghost pin-btn"}
                disabled={busy}
                aria-pressed={Boolean(facts.pin)}
                onClick={async () => {
                  setBusy(true);
                  const err = await onPin(!facts.pin);
                  setBusy(false);
                  setNote(err ?? (facts.pin ? "Taken off your tribe." : "Pinned to your tribe. Anyone who taps you on the map sees it."));
                  if (!err) sound.play(facts.pin ? "close" : "confirm", 0.5);
                }}
              >
                {facts.pin ? "Unpin from my tribe" : "Pin to my tribe"}
              </button>
            )}
            <button className="ghost" onClick={save} disabled={busy}>
              Save image
            </button>
            <button className="lit" onClick={share} disabled={busy}>
              Share their island
            </button>
          </div>
          {note && <p className="muted small-print">{note}</p>}
        </div>
      </div>
    </div>
  );
}
