"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRoom } from "@/lib/rooms";
import { rng } from "./world/layout";
import { EMOTES, type Emote } from "./world/fx";
import { sound } from "./world/audio";
import { Card, CardReveal, VARIANTS, VARIANT_INFO, cardKey, cardsOf, loadCards, pinCard, refreshCards, visitor, type CardEntry, type CardStore } from "./TradingCard";
import { useWallet } from "./CommunityJar";
import type { TradeView } from "./TradeUI";
import { FollowingPage, ListsPage, MailPage, type SocialState } from "./SocialLife";

/* ======================================================================
   Passport: every island you walk onto stamps a page
   ====================================================================== */

export type Visits = Record<string, string>;

export function loadVisits(): Visits {
  try {
    const v = JSON.parse(localStorage.getItem("vt_passport") ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
export function saveVisits(v: Visits) {
  localStorage.setItem("vt_passport", JSON.stringify(v));
}

const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function Stamp({ room, date, size = 112 }: { room: PublicRoom; date: string | null; size?: number }) {
  const r = rng(room.id);
  const rot = (r() - 0.5) * 26;
  const id = `s${room.id.replace(/[^a-z0-9]/gi, "")}`;
  // accent colours can be pale; darken them toward plum so every stamp reads like ink
  const ink = `color-mix(in oklab, ${room.spec?.accent ?? "#E2556B"} 62%, #2d2346)`;
  const name = room.profile.name.length > 22 ? room.profile.name.slice(0, 21) + "…" : room.profile.name;
  const shape = Math.floor(r() * 3);
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className={`stamp${date ? " on" : ""}`} style={{ transform: `rotate(${date ? rot : 0}deg)`, color: date ? ink : undefined }} aria-hidden>
      <defs>
        <path id={`${id}-top`} d="M 22 62 A 38 38 0 1 1 98 62" />
        <path id={`${id}-bot`} d="M 26 66 A 34 34 0 0 0 94 66" />
        <filter id={`${id}-ink`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={Math.floor(r() * 50)} />
          <feDisplacementMap in="SourceGraphic" scale="2.4" />
          <feComponentTransfer>
            <feFuncA type="discrete" tableValues="0 1 1 1 1 1 0.85 1" />
          </feComponentTransfer>
        </filter>
      </defs>
      <g filter={date ? `url(#${id}-ink)` : undefined} fill="none" stroke="currentColor">
        {shape === 0 && (
          <>
            <circle cx="60" cy="60" r="55" strokeWidth="3.5" />
            <circle cx="60" cy="60" r="45" strokeWidth="1.5" />
          </>
        )}
        {shape === 1 && (
          <>
            <rect x="6" y="6" width="108" height="108" rx="18" strokeWidth="3.5" />
            <circle cx="60" cy="60" r="44" strokeWidth="1.5" />
          </>
        )}
        {shape === 2 && (
          <>
            <path d="M60 4 L74 18 L96 14 L100 36 L116 50 L104 66 L110 88 L88 96 L78 116 L60 106 L42 116 L32 96 L10 88 L16 66 L4 50 L20 36 L24 14 L46 18 Z" strokeWidth="3" strokeLinejoin="round" />
            <circle cx="60" cy="60" r="42" strokeWidth="1.5" />
          </>
        )}
        <text fill="currentColor" stroke="none" fontSize="10.5" fontWeight="700" letterSpacing="0.5">
          <textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">
            {name}
          </textPath>
        </text>
        <text fill="currentColor" stroke="none" fontSize="8.5">
          <textPath href={`#${id}-bot`} startOffset="50%" textAnchor="middle">
            {date ? fmt(date) : "Not visited yet"}
          </textPath>
        </text>
        <text x="60" y="71" textAnchor="middle" fill="currentColor" stroke="none" fontSize="30" fontWeight="800" className="stamp-mono">
          {date ? initials(room.profile.name) : "?"}
        </text>
        {date && (
          <path d="M38 80 h44" strokeWidth="1.5" strokeDasharray="2 3" />
        )}
      </g>
    </svg>
  );
}

export function Passport({
  rooms,
  visits,
  name,
  avatar,
  onClose,
  onGo,
  social,
  others,
  onSocial,
  onFollowing,
}: {
  rooms: PublicRoom[];
  visits: Visits;
  name: string | null;
  avatar: string;
  onClose: () => void;
  onGo: (id: string) => void;
  social?: SocialState | null;
  others?: { id: string; name: string | null }[];
  onSocial?: () => void;
  onFollowing?: (ids: string[]) => void;
}) {
  const sorted = useMemo(() => [...rooms].sort((a, b) => (visits[a.id] ? 0 : 1) - (visits[b.id] ? 0 : 1) || (visits[a.id] ?? "").localeCompare(visits[b.id] ?? "")), [rooms, visits]);
  const got = rooms.filter((r) => visits[r.id]).length;
  const first = Object.values(visits).sort()[0];
  const done = got === rooms.length && rooms.length > 0;
  const [page, setPage] = useState<"stamps" | "cards" | "coins" | "following" | "mail" | "lists">("stamps");
  const mailCount = (social?.unread ?? 0) + (social?.friends?.filter((f) => f.state === "incoming").length ?? 0);
  const [cards, setCards] = useState<CardStore>({});
  const [open, setOpen] = useState<{ room: PublicRoom; entry: CardEntry } | null>(null);
  const [offers, setOffers] = useState<TradeView[]>([]);
  const loadOffers = () =>
    fetch(`/api/trades?visitor=${encodeURIComponent(visitor())}`)
      .then((r) => r.json())
      .then((j) => setOffers(j.outgoing ?? []))
      .catch(() => {});
  useEffect(() => {
    sound.play("book", 0.7);
    setCards(loadCards());
    // fresh serial numbers, signatures, and cards that came or went by trade
    refreshCards().then(setCards);
    loadOffers();
  }, []);
  const byRoom = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const tribe = Object.values(cards)
    .filter((c) => c.facts?.pin && byRoom.has(c.roomId))
    .sort((a, b) => (a.facts!.pin ?? 0) - (b.facts!.pin ?? 0));
  async function pin(entry: CardEntry, on: boolean) {
    const err = await pinCard(entry.facts!.id!, on);
    const next = await refreshCards();
    setCards(next);
    setOpen((o) => (o ? { ...o, entry: next[cardKey(entry.roomId, entry.variant)] ?? o.entry } : o));
    return err;
  }
  async function cancel(id: string) {
    await fetch("/api/trades", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "cancel", visitor: visitor(), id }) }).catch(() => {});
    loadOffers();
  }
  const ncards = rooms.filter((r) => cardsOf(cards, r.id).length).length;
  const total = Object.keys(cards).length;
  const signed = Object.values(cards).filter((c) => c.facts?.signedAt).length;
  return (
    <div className="passport-wrap" role="dialog" aria-modal="true" aria-label="Your passport" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="passport">
        <section className="pp-page pp-left">
          <span className="pp-kicker">Vibe Tribe passport</span>
          <div className="pp-photo">
            <img src={`/assets/chars/previews/${avatar}.png`} alt="" />
          </div>
          <dl>
            <dt>Holder</dt>
            <dd>{name ?? "Visitor"}</dd>
            <dt>Issued</dt>
            <dd>{first ? `${fmt(first)}, Tribe Center` : "Tribe Center"}</dd>
            <dt>Islands</dt>
            <dd>
              {got} of {rooms.length} visited
            </dd>
          </dl>
          <div className="pp-meter" aria-hidden>
            <span style={{ width: `${rooms.length ? (got / rooms.length) * 100 : 0}%` }} />
          </div>
          <div className="pp-tribe">
            <b>My tribe</b>
            <div className="pp-tribe-row">
              {[0, 1, 2, 3, 4].map((i) => {
                const c = tribe[i];
                const r = c && byRoom.get(c.roomId);
                return c && r ? (
                  <button key={i} className="pp-card" onClick={() => setOpen({ room: r, entry: c })} aria-label={`Tribe card ${i + 1}: ${r.profile.name}, ${VARIANT_INFO[c.variant].name}`}>
                    <Card room={r} rooms={rooms} art={c.art || null} variant={c.variant} facts={c.facts} small />
                  </button>
                ) : (
                  <span key={i} className="pp-tribe-empty" aria-hidden />
                );
              })}
            </div>
            <p className="pp-note">{tribe.length ? "Others see these when they tap you on the map, and can offer a trade for one." : "Open a card and pin it here. Five cards show who you are to everyone you meet."}</p>
          </div>
          <p className="pp-note">{done ? "Every island stamped. You've seen the whole tribe." : "Walk onto an island to get its stamp. Tap a missing one to go there."}</p>
          {done && <div className="pp-seal">Full tribe</div>}
          <div className="pp-mrz" aria-hidden>
            P&lt;VIBE&lt;TRIBE&lt;&lt;{(name ?? "VISITOR").toUpperCase().replace(/[^A-Z]/g, "<").slice(0, 14)}&lt;&lt;&lt;&lt;
          </div>
        </section>
        <section className="pp-page pp-right">
          <div className="seg pp-tabs" role="tablist" aria-label="Passport pages">
            <button role="tab" aria-selected={page === "stamps"} className={page === "stamps" ? "on" : ""} onClick={() => setPage("stamps")}>
              Stamps {got}/{rooms.length}
            </button>
            <button role="tab" aria-selected={page === "cards"} className={page === "cards" ? "on" : ""} onClick={() => { setPage("cards"); sound.play("flip", 0.5); }}>
              Cards {total}
            </button>
            <button role="tab" aria-selected={page === "coins"} className={page === "coins" ? "on" : ""} onClick={() => { setPage("coins"); sound.play("flip", 0.5); }}>
              Coins
            </button>
            {social && (
              <>
                <button role="tab" aria-selected={page === "following"} className={page === "following" ? "on" : ""} onClick={() => { setPage("following"); sound.play("flip", 0.5); }}>
                  Following
                </button>
                <button role="tab" aria-selected={page === "mail"} className={page === "mail" ? "on" : ""} onClick={() => { setPage("mail"); sound.play("flip", 0.5); }}>
                  Mail{mailCount > 0 && <span className="pp-mail-dot">{mailCount}</span>}
                </button>
                <button role="tab" aria-selected={page === "lists"} className={page === "lists" ? "on" : ""} onClick={() => { setPage("lists"); sound.play("flip", 0.5); }}>
                  Lists
                </button>
              </>
            )}
          </div>
          {page === "following" && social ? (
            <FollowingPage rooms={rooms} following={social.following ?? []} onGo={onGo} onChange={(ids) => onFollowing?.(ids)} />
          ) : page === "mail" && social ? (
            <MailPage friends={social.friends ?? []} others={others ?? []} onChange={() => onSocial?.()} />
          ) : page === "lists" ? (
            <ListsPage rooms={rooms} onGo={onGo} />
          ) : page === "coins" ? (
            <CoinsPage rooms={rooms} />
          ) : page === "cards" ? (
            <div className="pp-cards">
              {offers.length > 0 && (
                <div className="pp-offers pp-wide">
                  <b>Your offers</b>
                  {offers.map((o) => (
                    <p key={o.id}>
                      {o.give ? `${byRoom.get(o.give.roomId)?.profile.name ?? "A card"} (${VARIANT_INFO[o.give.variant].name.toLowerCase()})` : "A card"}
                      {o.want ? ` for their ${byRoom.get(o.want.roomId)?.profile.name ?? "card"} (${VARIANT_INFO[o.want.variant].name.toLowerCase()})` : " as a gift"}, waiting for an answer.{" "}
                      <button className="linkish" onClick={() => cancel(o.id)}>
                        Cancel offer
                      </button>
                    </p>
                  ))}
                </div>
              )}
              <p className="pp-note pp-wide">
                {ncards === 0
                  ? "Open an island's profile and press Collect card. Taller islands give rarer cards."
                  : `${ncards} of ${rooms.length} islands, ${total} ${total === 1 ? "card" : "cards"}${signed ? `, ${signed} signed` : ""}. Each island has ${VARIANTS.length} versions: come back at night, in the rain, at golden hour or when it snows where the owner lives.`}
              </p>
              {[...rooms].sort((a, b) => cardsOf(cards, b.id).length - cardsOf(cards, a.id).length).map((r) =>
                cardsOf(cards, r.id).length ? (
                  cardsOf(cards, r.id).map((c) => (
                    <button key={`${r.id}${c.variant}`} className="pp-card" onClick={() => setOpen({ room: r, entry: c })} aria-label={`${r.profile.name}, ${VARIANT_INFO[c.variant].name} card`}>
                      <Card room={r} rooms={rooms} art={c.art || null} variant={c.variant} facts={c.facts} small />
                    </button>
                  ))
                ) : (
                  <button key={r.id} className="pp-card missing" onClick={() => onGo(r.id)} aria-label={`${r.profile.name}, not collected. Go there.`} title={`Go to ${r.profile.name}`}>
                    <span>?</span>
                  </button>
                ),
              )}
            </div>
          ) : (
          <div className="pp-grid">
            {sorted.map((r) => (
              <button
                key={r.id}
                className="pp-slot"
                onClick={() => {
                  if (!visits[r.id]) onGo(r.id);
                }}
                title={visits[r.id] ? `${r.profile.name}, stamped ${fmt(visits[r.id])}` : `Go to ${r.profile.name}`}
                aria-label={visits[r.id] ? `${r.profile.name}, stamped` : `${r.profile.name}, not visited. Go there.`}
              >
                <Stamp room={r} date={visits[r.id] ?? null} />
              </button>
            ))}
          </div>
          )}
        </section>
        <button className="pp-close ghost small" onClick={onClose}>
          Close
        </button>
      </div>
      {open && <CardReveal room={open.room} rooms={rooms} art={open.entry.art || null} variant={open.entry.variant} facts={open.entry.facts} isNew={false} onClose={() => setOpen(null)} onPin={(on) => pin(open.entry, on)} />}
    </div>
  );
}

/** the moment a new island stamps your passport */
export function StampFlash({ room, date, count, total }: { room: PublicRoom; date: string; count: number; total: number }) {
  return (
    <div className="stamp-flash" role="status">
      <div className="stamp-thunk">
        <Stamp room={room} date={date} size={132} />
      </div>
      <p>
        <b>Stamped: {room.profile.name}</b>
        <span>
          {count} of {total} islands in your passport
        </span>
      </p>
    </div>
  );
}

/* ======================================================================
   Paper-plane notes
   ====================================================================== */

export function NoteComposer({ room, name, onClose, onSent }: { room: PublicRoom; name: string | null; onClose: () => void; onSent: (n: string, text: string) => Promise<string | null> }) {
  const [n, setN] = useState(name ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="picker-wrap" role="dialog" aria-modal="true" aria-label={`Send a note to ${room.profile.name}`}>
      <form
        className="picker note-card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          const problem = await onSent(n.trim(), text.trim());
          setBusy(false);
          if (problem) setErr(problem);
        }}
      >
        <h2>A note for {room.profile.name}</h2>
        <p>Fold it into a paper plane and it flies to their island's mailbox. It lands in their guestbook, and everyone on the map sees it fly.</p>
        <label className="picker-name">
          <span>Your note</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={200} rows={3} required autoFocus placeholder="Loved the room. Your launch looks great." />
          <small className="muted">{200 - text.length} characters left</small>
        </label>
        <label className="picker-name">
          <span>Signed</span>
          <input value={n} onChange={(e) => setN(e.target.value)} maxLength={40} required placeholder="Your name" />
        </label>
        {err && <p className="form-error">{err}</p>}
        <div className="picker-actions">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="lit" disabled={busy || !text.trim() || !n.trim()}>
            {busy ? "Folding…" : "Fold and throw"}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ======================================================================
   Emotes
   ====================================================================== */

export function EmoteTray({ onPick, onClose }: { onPick: (e: Emote) => void; onClose: () => void }) {
  return (
    <div className="emote-tray" role="menu" aria-label="Emotes">
      {EMOTES.map((e) => (
        <button
          key={e.id}
          role="menuitem"
          onClick={() => {
            onPick(e.id);
            onClose();
          }}
        >
          <EmoteIcon id={e.id} />
          <span>{e.label}</span>
          <kbd className="hide-sm">{e.key}</kbd>
        </button>
      ))}
    </div>
  );
}

function EmoteIcon({ id }: { id: Emote }) {
  const p = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (id === "wave")
    return (
      <svg {...p}>
        <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6 7-2.6 0-4.3-1.6-5.5-3.6L4 13.6a1.5 1.5 0 0 1 2.4-1.7L8 14" />
        <path d="M19 3c1 1 1.6 2.2 1.8 3.5M3.5 8c.2-1.3.8-2.5 1.8-3.5" />
      </svg>
    );
  if (id === "cheer")
    return (
      <svg {...p}>
        <path d="M12 3v3M5 6l2 2M19 6l-2 2M4 13h3M17 13h3" />
        <path d="M8 21l2-7h4l2 7M10 14l-1-4M14 14l1-4" />
      </svg>
    );
  if (id === "yes")
    return (
      <svg {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12.5l2.6 2.6L16 9.6" />
      </svg>
    );
  return (
    <svg {...p}>
      <path d="M5 21v-5h10M9 16V9a3 3 0 0 1 6 0v3h4v9" />
      <circle cx="12" cy="4" r="1.5" />
    </svg>
  );
}

/* ======================================================================
   Photo mode
   ====================================================================== */

type Frame = "none" | "polaroid" | "postcard" | "film";
const FRAMES: { id: Frame; label: string }[] = [
  { id: "none", label: "No frame" },
  { id: "polaroid", label: "Instant" },
  { id: "postcard", label: "Postcard" },
  { id: "film", label: "Film" },
];

const ink = "#2D2346";
const STICKERS: { id: string; label: string; svg: string }[] = [
  {
    id: "sun",
    label: "Sun",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g stroke="#fff" stroke-width="14" stroke-linecap="round"><path d="M50 8v12M50 80v12M8 50h12M80 50h12M20 20l9 9M71 71l9 9M80 20l-9 9M29 71l-9 9"/></g><circle cx="50" cy="50" r="26" fill="#fff"/><g stroke="${ink}" stroke-width="5" stroke-linecap="round"><path d="M50 10v10M50 80v10M10 50h10M80 50h10M22 22l7 7M71 71l7 7M78 22l-7 7M29 71l-7 7"/></g><circle cx="50" cy="50" r="22" fill="#FFC86B" stroke="${ink}" stroke-width="5"/><path d="M41 52q9 8 18 0" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><circle cx="43" cy="45" r="3" fill="${ink}"/><circle cx="57" cy="45" r="3" fill="${ink}"/></svg>`,
  },
  {
    id: "island",
    label: "Island",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 44h80l-14 14-14 22-12 10-12-10-14-22z" fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round"/><path d="M14 46h72l-12 12-13 20-11 9-11-9-13-20z" fill="#C9A7BF" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/><rect x="12" y="38" width="76" height="11" rx="5.5" fill="#A8DC8A" stroke="${ink}" stroke-width="4.5"/><path d="M60 38V20" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/><path d="M60 20c-8-6-16-4-20 2 8-1 14 0 20-2zM60 20c6-8 15-8 20-3-8 0-14 1-20 3z" fill="#7CC46A" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/></svg>`,
  },
  {
    id: "cloud",
    label: "Cloud",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70"><path d="M22 58a14 14 0 0 1 0-28 20 20 0 0 1 38-8 15 15 0 0 1 22 12 12 12 0 0 1-2 24z" fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round"/><path d="M22 58a14 14 0 0 1 0-28 20 20 0 0 1 38-8 15 15 0 0 1 22 12 12 12 0 0 1-2 24z" fill="#FFE9EF" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/></svg>`,
  },
  {
    id: "sparkle",
    label: "Sparkle",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 6c4 24 10 30 34 34-24 4-30 10-34 34-4-24-10-30-34-34 24-4 30-10 34-34z" fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round"/><path d="M50 10c4 22 9 27 30 30-21 3-26 8-30 30-4-22-9-27-30-30 21-3 26-8 30-30z" fill="#B8A6F0" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/></svg>`,
  },
  {
    id: "badge",
    label: "Badge",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="#fff"/><circle cx="60" cy="60" r="47" fill="#F7A6B8" stroke="${ink}" stroke-width="5"/><text x="60" y="56" text-anchor="middle" font-family="Shantell Sans, Comic Sans MS, sans-serif" font-weight="800" font-size="21" fill="${ink}">Vibe</text><text x="60" y="80" text-anchor="middle" font-family="Shantell Sans, Comic Sans MS, sans-serif" font-weight="800" font-size="21" fill="${ink}">Tribe</text></svg>`,
  },
];
const stickerUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

type Placed = { key: number; id: string; x: number; y: number; s: number; r: number };

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

export function PhotoMode({ snapshot, onClose, name }: { snapshot: () => string | null; onClose: () => void; name: string | null }) {
  const [frame, setFrame] = useState<Frame>("polaroid");
  const [tilt, setTilt] = useState(true);
  const [caption, setCaption] = useState("Greetings from Vibe Tribe");
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [shot, setShot] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);
  const drag = useRef<{ key: number; dx: number; dy: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (shot) setShot(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [shot, onClose]);

  const addSticker = (id: string) => {
    sound.play("pluck", 0.5);
    setPlaced((p) => [...p, { key: Date.now(), id, x: 0.5 + (Math.random() - 0.5) * 0.2, y: 0.42 + (Math.random() - 0.5) * 0.2, s: 0.14, r: (Math.random() - 0.5) * 30 }]);
  };

  async function take() {
    const data = snapshot();
    if (!data) return;
    sound.play("shutter", 0.9);
    setFlash((f) => f + 1);
    const img = await loadImage(data);
    const W = img.naturalWidth;
    const H = img.naturalHeight;
    const base = document.createElement("canvas");
    base.width = W;
    base.height = H;
    const b = base.getContext("2d")!;
    b.drawImage(img, 0, 0);
    if (tilt) {
      // tilt-shift: blur the top and bottom bands, keep the middle sharp
      const blur = document.createElement("canvas");
      blur.width = W;
      blur.height = H;
      const bl = blur.getContext("2d")!;
      bl.filter = `blur(${Math.round(W / 220)}px) saturate(1.15)`;
      bl.drawImage(img, 0, 0);
      bl.filter = "none";
      bl.globalCompositeOperation = "destination-in";
      const g = bl.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(0.3, "rgba(0,0,0,0)");
      g.addColorStop(0.62, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,1)");
      bl.fillStyle = g;
      bl.fillRect(0, 0, W, H);
      b.drawImage(blur, 0, 0);
      b.fillStyle = "rgba(255,240,230,0.04)";
      b.fillRect(0, 0, W, H);
    }
    for (const p of placed) {
      const st = STICKERS.find((s) => s.id === p.id);
      if (!st) continue;
      const si = await loadImage(stickerUrl(st.svg));
      const sw = p.s * W;
      const sh = (sw * si.naturalHeight) / Math.max(1, si.naturalWidth);
      b.save();
      b.translate(p.x * W, p.y * H);
      b.rotate((p.r * Math.PI) / 180);
      b.shadowColor = "rgba(45,35,70,0.35)";
      b.shadowOffsetY = W / 300;
      b.shadowBlur = W / 200;
      b.drawImage(si, -sw / 2, -sh / 2, sw, sh);
      b.restore();
    }
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "sans-serif";
    let out = base;
    if (frame !== "none") {
      const pad = Math.round(W * 0.035);
      const foot = frame === "polaroid" ? Math.round(H * 0.2) : frame === "postcard" ? Math.round(H * 0.15) : pad * 2.2;
      const top = frame === "film" ? pad * 2.2 : pad;
      out = document.createElement("canvas");
      out.width = W + pad * 2;
      out.height = H + top + foot;
      const o = out.getContext("2d")!;
      if (frame === "film") {
        o.fillStyle = "#17121F";
        o.fillRect(0, 0, out.width, out.height);
        o.fillStyle = "#F4EDE0";
        const hole = pad * 0.9;
        for (let x = pad; x < out.width - hole; x += hole * 2.1) {
          o.beginPath();
          o.roundRect(x, top * 0.32, hole, hole * 0.75, hole * 0.2);
          o.roundRect(x, out.height - top * 0.32 - hole * 0.75, hole, hole * 0.75, hole * 0.2);
          o.fill();
        }
      } else {
        o.fillStyle = frame === "postcard" ? "#FFF6E6" : "#FFFDF8";
        o.fillRect(0, 0, out.width, out.height);
      }
      o.drawImage(base, pad, top);
      if (frame === "film") {
        o.fillStyle = "#FFB547";
        o.font = `600 ${Math.round(W / 46)}px ui-monospace, monospace`;
        const d = new Date();
        o.fillText(`VIBE TRIBE  ${String(d.getDate()).padStart(2, "0")} ${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getFullYear()).slice(2)}`, pad * 1.6, top + H - pad * 0.9);
      } else {
        o.fillStyle = ink;
        const fs = Math.round(foot * (frame === "polaroid" ? 0.24 : 0.3));
        o.font = `700 ${fs}px ${font}`;
        o.textBaseline = "middle";
        // the credit sits under the caption, so long captions never collide with it
        const credit = frame === "polaroid" && name;
        o.fillText(caption.slice(0, 60), pad * 1.3, top + H + foot * (credit ? 0.4 : 0.5), out.width - pad * 2.6);
        if (frame === "postcard") {
          // a postmark in the corner
          const cx = out.width - pad * 3.6,
            cy = top + H + foot / 2,
            r = foot * 0.36;
          o.strokeStyle = "#E2556B";
          o.lineWidth = Math.max(2, W / 500);
          o.beginPath();
          o.arc(cx, cy, r, 0, Math.PI * 2);
          o.stroke();
          o.beginPath();
          o.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
          o.stroke();
          for (let i = 0; i < 4; i++) {
            o.beginPath();
            o.moveTo(cx - r * 2.6, cy - r * 0.45 + i * r * 0.3);
            o.bezierCurveTo(cx - r * 2.1, cy - r * 0.6 + i * r * 0.3, cx - r * 1.6, cy - r * 0.3 + i * r * 0.3, cx - r * 1.1, cy - r * 0.45 + i * r * 0.3);
            o.stroke();
          }
          o.fillStyle = "#E2556B";
          o.font = `700 ${Math.round(r * 0.36)}px ${font}`;
          o.textAlign = "center";
          o.fillText("Tribe", cx, cy - r * 0.12);
          o.fillText("Center", cx, cy + r * 0.3);
          o.textAlign = "left";
        } else if (name) {
          o.globalAlpha = 0.6;
          o.font = `500 ${Math.round(fs * 0.6)}px ${font}`;
          o.fillText(`by ${name}`, pad * 1.3, top + H + foot * 0.72);
          o.globalAlpha = 1;
        }
      }
    }
    setShot(out.toDataURL("image/png"));
  }

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = stage.current;
    if (!d || !el) return;
    const r = el.getBoundingClientRect();
    setPlaced((p) => p.map((s) => (s.key === d.key ? { ...s, x: (e.clientX - r.left) / r.width - d.dx, y: (e.clientY - r.top) / r.height - d.dy } : s)));
  };

  return (
    <div className={`photo-mode frame-${frame}`}>
      <div className="photo-stage" ref={stage} onPointerMove={onMove} onPointerUp={() => (drag.current = null)}>
        {tilt && (
          <>
            <div className="tilt top" />
            <div className="tilt bottom" />
          </>
        )}
        <div className="photo-guide" aria-hidden />
        {placed.map((p) => {
          const st = STICKERS.find((s) => s.id === p.id)!;
          return (
            <img
              key={p.key}
              src={stickerUrl(st.svg)}
              alt=""
              className="placed"
              draggable={false}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.s * 100}%`, transform: `translate(-50%, -50%) rotate(${p.r}deg)` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                const r = stage.current!.getBoundingClientRect();
                drag.current = { key: p.key, dx: (e.clientX - r.left) / r.width - p.x, dy: (e.clientY - r.top) / r.height - p.y };
              }}
              onDoubleClick={() => setPlaced((all) => all.filter((x) => x.key !== p.key))}
              onWheel={(e) => setPlaced((all) => all.map((x) => (x.key === p.key ? { ...x, s: Math.min(0.4, Math.max(0.06, x.s * (e.deltaY < 0 ? 1.1 : 0.9))) } : x)))}
            />
          );
        })}
        {flash > 0 && <div className="flash" key={flash} />}
      </div>

      <div className="photo-top">
        <b>Photo mode</b>
        <span className="hide-sm">Drag the world to frame it, scroll to zoom. Drag stickers, scroll on one to resize, double-click to remove.</span>
      </div>

      <div className="photo-bar">
        <div className="photo-group" role="radiogroup" aria-label="Frame">
          {FRAMES.map((f) => (
            <button key={f.id} role="radio" aria-checked={frame === f.id} className={frame === f.id ? "on" : ""} onClick={() => setFrame(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={tilt} onChange={(e) => setTilt(e.target.checked)} /> Miniature blur
        </label>
        <div className="photo-group stickers" aria-label="Stickers">
          {STICKERS.map((s) => (
            <button key={s.id} onClick={() => addSticker(s.id)} aria-label={`Add ${s.label} sticker`} title={`Add ${s.label} sticker`}>
              <img src={stickerUrl(s.svg)} alt="" />
            </button>
          ))}
        </div>
        {frame !== "none" && frame !== "film" && <input className="caption-input" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={60} aria-label="Caption" />}
        <div className="photo-actions">
          <button className="ghost" onClick={onClose}>
            Done
          </button>
          <button className="lit shutter" onClick={take}>
            Take photo
          </button>
        </div>
      </div>

      {shot && (
        <div className="picker-wrap" role="dialog" aria-modal="true" aria-label="Your photo">
          <div className="picker photo-result">
            <img src={shot} alt="Your photo of the islands" />
            <div className="picker-actions">
              <button className="ghost" onClick={() => setShot(null)}>
                Take another
              </button>
              <a className="lit" href={shot} download={`vibe-tribe-${Date.now()}.png`} onClick={() => sound.play("confirm", 0.5)}>
                Save photo
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- coins: what you earned and where you gave them ---------- */

const EARN_LABEL: Record<string, string> = { stamp: "Passport stamps", card: "Cards collected", question: "Questions asked", day: "Days you came back" };

function CoinsPage({ rooms }: { rooms: PublicRoom[] }) {
  const { wallet } = useWallet();
  const byId = new Map(rooms.map((r) => [r.id, r]));
  if (!wallet) return <p className="pp-empty">Counting your coins…</p>;
  return (
    <div className="pp-coins">
      <p className="pp-purse">
        <span className="coin" aria-hidden />
        <b>{wallet.balance}</b> {wallet.balance === 1 ? "coin" : "coins"}
        {wallet.daily > 0 && <em> (+{wallet.daily} for coming back today)</em>}
      </p>
      <p className="pp-hint">Earn 5 for each new stamp, 10 for each card, 3 for your first question on an island, and 5 every day you come back. Give them to islands from their Support tab, or to the jar at Tribe Center.</p>
      {wallet.earned.length > 0 && (
        <ul className="pp-earned">
          {wallet.earned.map((e) => (
            <li key={e.reason}>
              <span>{EARN_LABEL[e.reason] ?? e.reason}</span> <b>+{e.total}</b>
            </li>
          ))}
        </ul>
      )}
      {wallet.history.length > 0 && (
        <>
          <b className="pp-sub">Where your coins went</b>
          <ul className="pp-gifts">
            {wallet.history.map((h) => (
              <li key={h.created_at}>
                {h.amount} to {h.room_id ? (byId.get(h.room_id)?.profile.name ?? "an island") : "the community jar"}
                {h.thanked_at && <em>, they said thanks</em>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
