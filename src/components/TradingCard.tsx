"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicRoom } from "@/lib/rooms";
import { towerTiles } from "./world/layout";
import { sound } from "./world/audio";

/**
 * Collectible trading cards: one per island, with the island's own render as the art.
 * Higher islands are rarer cards with more foil. Collect from a profile, keep them in the passport,
 * save or share them as an image.
 */

export type CardStore = Record<string, { art: string; at: string }>;

export function loadCards(): CardStore {
  try {
    const v = JSON.parse(localStorage.getItem("vt_cards") ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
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

export function Card({ room, rooms, art, small }: { room: PublicRoom; rooms: PublicRoom[]; art: string | null; small?: boolean }) {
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
      className={`tcard r${rr.level}${small ? " small" : ""}`}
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
        <div className="tcard-art">{art ? <img src={art} alt="" /> : <span />}</div>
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
          </>
        )}
        <footer>
          <span>{p.owner ?? "Vibe Tribe"}</span>
          <span>
            {rr.name}, #{String(n).padStart(2, "0")} of {rooms.length}
          </span>
        </footer>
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

export async function cardPng(room: PublicRoom, rooms: PublicRoom[], art: string | null): Promise<Blob | null> {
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
  g.fillText((p.owner ?? "Vibe Tribe").slice(0, 26), 64, H - 74);
  g.textAlign = "right";
  g.fillText(`${rr.name}, #${String(cardNumber(room, rooms)).padStart(2, "0")} of ${rooms.length}`, W - 64, H - 74);
  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

/* ---------- the reveal: the card flips over from its back ---------- */

export function CardReveal({ room, rooms, art, isNew, onClose }: { room: PublicRoom; rooms: PublicRoom[]; art: string | null; isNew: boolean; onClose: () => void }) {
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
    const blob = await cardPng(room, rooms, art);
    setBusy(false);
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `vibe-tribe-card-${room.slug}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    sound.play("confirm", 0.5);
  }
  async function share() {
    const url = `${location.origin}/p/${room.slug}`;
    setBusy(true);
    const blob = await cardPng(room, rooms, art);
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
            <Card room={room} rooms={rooms} art={art} />
          </div>
        </div>
        <div className={`card-caption${flipped ? " show" : ""}`}>
          <p>
            {isNew ? (
              <>
                <b>{rr.name} card collected.</b> It&apos;s in your passport.
              </>
            ) : (
              <b>{rr.name} card</b>
            )}
          </p>
          <div className="picker-actions">
            <button className="ghost" onClick={onClose}>
              Close
            </button>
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
