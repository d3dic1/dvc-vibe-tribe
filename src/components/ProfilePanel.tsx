"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import type { PublicRoom } from "@/lib/rooms";
import { towerTiles } from "./world/layout";
import { sound } from "./world/audio";
import { openLabel, openStatus, hoursSummary } from "@/lib/hours";
import { CardReveal, VARIANT_INFO, cardArt, cardKey, cardsOf, loadCards, registerCard, saveCards, variantNow, type CardEntry, type Variant } from "./TradingCard";
import type { IslandWeather } from "@/lib/weather";
import { DemoTab, DiaryTab, IntroButton, LaunchSoon, OwnerBell, SupportTab, Testimonials } from "./IslandLife";
import { swapPartners } from "@/lib/swap";
import { BoostButton, CollectionPicker, FollowButton, IslandHappenings, ShareMenu, type SocialState } from "./SocialLife";

type Props = {
  room: PublicRoom;
  rooms: PublicRoom[];
  trails: { a: string; b: string; count: number }[];
  postcard?: string | null;
  myVote: number;
  onVote: (v: -1 | 1) => void;
  onClose: () => void;
  onVisit: (slug: string) => void;
  preview?: boolean;
  /** the real weather at the owner's, for snow and storm cards */
  weather?: IslandWeather | null;
  /** the owner is on Vibe Tribe right now: their lantern is lit and the bell rings */
  ownerOnline?: boolean;
  /** meetups, polls, stalls and moods on the map, and the islands this visitor follows */
  social?: SocialState | null;
  onFollowing?: (ids: string[]) => void;
};

type Tab = "story" | "work" | "demo" | "updates" | "diary" | "ask" | "guestbook" | "support";

export function ProfilePanel({ room, rooms, trails, postcard, myVote, onVote, onClose, onVisit, preview, weather, ownerOnline, social, onFollowing }: Props) {
  const p = room.profile;
  const [tab, setTab] = useState<Tab>("story");
  const [sharing, setSharing] = useState(false);
  const [listing, setListing] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const link = `${origin}/p/${room.slug}`;
  // worked out after mount: the server does not know the visitor's clock
  const [hoursText, setHoursText] = useState<{ label: string; open: boolean; summary: string } | null>(null);
  useEffect(() => {
    if (!p.hours) return setHoursText(null);
    const s = openStatus(p.hours);
    const label = openLabel(s);
    setHoursText(s && label ? { label, open: s.open, summary: hoursSummary(p.hours) } : null);
  }, [p.hours]);
  const [card, setCard] = useState<{ entry: CardEntry; isNew: boolean } | null>(null);
  // the card you'd get right now depends on the sky, the owner's weather and launches
  const [variant, setVariant] = useState<Variant>("day");
  const [owned, setOwned] = useState<CardEntry[]>([]);
  useEffect(() => {
    setVariant(variantNow(room, weather));
    setOwned(cardsOf(loadCards(), room.id));
    // the sky keeps moving while the profile is open (dusk falls, the whale surfaces)
    const t = setInterval(() => setVariant(variantNow(room, weather)), 3000);
    return () => clearInterval(t);
  }, [room, weather]);
  const hasThis = owned.some((c) => c.variant === variant);
  async function collect() {
    const store = loadCards();
    const v = variantNow(room, weather);
    setVariant(v);
    const key = cardKey(room.id, v);
    if (store[key]) return setCard({ entry: store[key], isNew: false });
    const src = postcard ?? (room.hasImage ? `/api/rooms/image/${room.versionId}` : null);
    let art: string | null = null;
    if (src) art = await cardArt(src).catch(() => null);
    const entry: CardEntry = { roomId: room.id, variant: v, art: art ?? "", at: new Date().toISOString() };
    entry.facts = await registerCard(room.id, v, art);
    store[key] = entry;
    saveCards(store);
    setOwned(cardsOf(store, room.id));
    setCard({ entry, isNew: true });
  }

  useEffect(() => {
    closeRef.current?.focus();
    const list: string[] = JSON.parse(localStorage.getItem("vt_saved") ?? "[]");
    setSaved(list.includes(room.slug));
    setTab("story");
    setQr(null);
    setSharing(false);
  }, [room.slug]);

  const neighbours = useMemo(() => {
    const adj = rooms.filter((r) => r.id !== room.id && Math.abs(r.gx - room.gx) + Math.abs(r.gy - room.gy) === 1);
    const walked = trails
      .filter((t) => t.a === room.id || t.b === room.id)
      .sort((a, b) => b.count - a.count)
      .map((t) => rooms.find((r) => r.id === (t.a === room.id ? t.b : t.a)))
      .filter((r): r is PublicRoom => Boolean(r));
    const seen = new Set<string>();
    const out: { r: PublicRoom; why: string }[] = [];
    for (const r of walked) if (!seen.has(r.id)) { seen.add(r.id); out.push({ r, why: "Visitors walk here next" }); }
    for (const r of adj) if (!seen.has(r.id)) { seen.add(r.id); out.push({ r, why: "Next door" }); }
    return out.slice(0, 3);
  }, [rooms, trails, room]);

  async function toggleQr() {
    if (qr) return setQr(null);
    setQr(await QRCode.toString(link, { type: "svg", margin: 1, color: { dark: "#121A2B", light: "#EFE8D8" } }));
  }
  function toggleSave() {
    const list: string[] = JSON.parse(localStorage.getItem("vt_saved") ?? "[]");
    const next = list.includes(room.slug) ? list.filter((s) => s !== room.slug) : [...list, room.slug];
    localStorage.setItem("vt_saved", JSON.stringify(next));
    setSaved(next.includes(room.slug));
  }

  const tiles = towerTiles(room.net);
  const tabs: [Tab, string][] = [
    ["story", "Story"],
    ["work", "Featured work"],
    ...(p.demo ? ([["demo", "Try it"]] as [Tab, string][]) : []),
    ["updates", "Updates"],
    ["diary", "Diary"],
    ["ask", `Ask ${p.owner?.split(" ")[0] ?? "them"}`],
    ["guestbook", "Guestbook"],
    ["support", "Support"],
  ];
  const swapWith = useMemo(() => {
    const id = swapPartners(rooms.map((r) => r.id)).get(room.id);
    return id ? rooms.find((r) => r.id === id) ?? null : null;
  }, [rooms, room.id]);

  return (
    <div className="profile-wrap" role="dialog" aria-modal="true" aria-label={`${p.name} profile`} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <article className="profile" style={{ ["--accent" as string]: room.spec?.accent ?? "#F4B860" }}>
        <div className="profile-bar">
          <button className="crumb" onClick={onClose}>
            World map <span aria-hidden>/</span> <b>{p.name}</b>
          </button>
          <div className="bar-actions">
            {!preview && (
              <>
                <button onClick={toggleSave} aria-pressed={saved}>
                  {saved ? "Saved" : "Save"}
                </button>
                <button onClick={() => setListing(true)} className="hide-sm">
                  Add to collection
                </button>
                <button onClick={toggleQr} className="hide-sm">
                  QR code
                </button>
                <span className="share-anchor">
                  <button className="accent-text" onClick={() => setSharing((s) => !s)} aria-expanded={sharing}>
                    Share
                  </button>
                  {sharing && <ShareMenu room={room} link={link} onClose={() => setSharing(false)} onList={() => (setSharing(false), setListing(true))} />}
                </span>
              </>
            )}
            <button ref={closeRef} className="close" onClick={onClose} aria-label="Close profile">
              ×
            </button>
          </div>
        </div>

        <div className="profile-scroll">
          <section className="profile-hero">
            <figure className="postcard" aria-hidden>
              {postcard ? <img src={postcard} alt="" /> : room.hasImage ? <img src={`/api/rooms/image/${room.versionId}`} alt="" className="contain" /> : <span className="postcard-blank" />}
              <figcaption>
                {towerTiles(room.net) > 1 ? `${towerTiles(room.net)}-tier island` : "Island"} at plot {room.gx}, {room.gy}
              </figcaption>
            </figure>
            <div className="hero-text">
              <h1>{p.name}</h1>
              <p className="who">
                {[p.owner, p.location ?? p.country, p.category].filter(Boolean).join(", ")}
              </p>
              <p className="tagline">{p.tagline}</p>
              <OwnerBell room={room} online={Boolean(ownerOnline)} disabled={preview} />
              <LaunchSoon room={room} disabled={preview} />
              {hoursText && (
                <p className={`open-pill big${hoursText.open ? " is-open" : ""}`}>{hoursText.label}</p>
              )}
              <div className="hero-actions">
                <a className="lit" href={p.cta.url} target="_blank" rel="noopener noreferrer">
                  {p.cta.label}
                </a>
                {p.contact && (
                  <a className="ghost" href={p.contact.url} target="_blank" rel="noopener noreferrer">
                    {p.contact.label}
                  </a>
                )}
                <IntroButton room={room} />
                {!preview && onFollowing && <FollowButton room={room} following={Boolean(social?.following?.includes(room.id))} onChange={onFollowing} />}
                {!preview && (
                  <button className="ghost card-btn" onClick={collect}>
                    {hasThis ? "View card" : variant === "day" ? "Collect card" : `Collect the ${VARIANT_INFO[variant].name.toLowerCase()} card`}
                    {owned.length > 0 && <span className="card-count">{owned.length}/9</span>}
                  </button>
                )}
                <div className="vote" role="group" aria-label="Vote">
                  <button aria-pressed={myVote === 1} onClick={() => onVote(1)} disabled={preview}>
                    <span aria-hidden>↑</span> Upvote
                  </button>
                  <button aria-pressed={myVote === -1} onClick={() => onVote(-1)} disabled={preview}>
                    <span aria-hidden>↓</span> Downvote
                  </button>
                </div>
              </div>
              <p className="tower-read">
                {room.net} net {Math.abs(room.net) === 1 ? "vote" : "votes"}, {tiles} {tiles === 1 ? "tier" : "tiers"} high.
                {" "}
                {10 - (((room.net % 10) + 10) % 10)} more to rise a tier.
              </p>
            </div>
            {qr && <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} />}
          </section>

          {!preview && <IslandHappenings room={room} social={social ?? null} />}

          <nav className="tabs" role="tablist">
            {tabs.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => {
                  setTab(k);
                  sound.play("flip", 0.5);
                }}>
                {label}
                {k === "updates" && room.updates.length > 0 && <span className="pip">{room.updates.length}</span>}
              </button>
            ))}
          </nav>

          <div className="tab-body">
            {tab === "story" && (
              <div className="story-grid">
                <div className="story">
                  <h2>Why {p.name} exists</h2>
                  <p>{p.story}</p>
                  {p.skills && p.skills.length > 0 && (
                    <ul className="chips">
                      {p.skills.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  )}
                  <Testimonials room={room} />
                </div>
                <dl className="facts">
                  {p.stat && (
                    <div className="fact big">
                      <dt>
                        {p.stat.label}, as of {p.stat.asOf}
                      </dt>
                      <dd>{p.stat.value}</dd>
                    </div>
                  )}
                  {p.price && (
                    <div className="fact">
                      <dt>Price</dt>
                      <dd>{p.price}</dd>
                    </div>
                  )}
                  {p.audience && (
                    <div className="fact">
                      <dt>Made for</dt>
                      <dd>{p.audience}</dd>
                    </div>
                  )}
                  {p.problem && (
                    <div className="fact">
                      <dt>The problem</dt>
                      <dd>{p.problem}</dd>
                    </div>
                  )}
                  {(p.location || p.country) && (
                    <div className="fact">
                      <dt>Based in</dt>
                      <dd>{p.location ?? p.country}</dd>
                    </div>
                  )}
                  {hoursText && (
                    <div className="fact">
                      <dt>Hours</dt>
                      <dd>{hoursText.summary}</dd>
                    </div>
                  )}
                  {p.availableForWork && (
                    <div className="fact">
                      <dt>Availability</dt>
                      <dd>Taking on new work</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
            {tab === "work" &&
              (p.featured?.length ? (
                <ul className="work">
                  {p.featured.map((f) => (
                    <li key={f.title}>
                      <svg viewBox="0 0 40 28" aria-hidden>
                        <rect x="1" y="1" width="38" height="26" rx="2" />
                        <path d="M16 8 L26 14 L16 20 Z" />
                      </svg>
                      <div>
                        {f.url ? (
                          <a href={f.url} target="_blank" rel="noopener noreferrer">
                            {f.title}
                          </a>
                        ) : (
                          <b>{f.title}</b>
                        )}
                        <p>{f.description}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">{p.name} hasn&apos;t pinned any work yet.</p>
              ))}
            {tab === "updates" &&
              (room.updates.length ? (
                <ul className="updates">
                  {room.updates.map((u) => (
                    <li key={u.id}>
                      <time>{new Date(u.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</time>
                      <p>
                        {u.text}{" "}
                        {u.url && (
                          <a href={u.url} target="_blank" rel="noopener noreferrer">
                            Open
                          </a>
                        )}
                      </p>
                      <BoostButton id={u.id} boosts={u.boosts ?? 0} disabled={preview} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">No launches yet. When {p.name} posts one, a light rises over the room for 48 hours.</p>
              ))}
            {tab === "demo" && <DemoTab room={room} />}
            {tab === "diary" && <DiaryTab room={room} />}
            {tab === "support" && <SupportTab room={room} disabled={preview} />}
            {tab === "ask" && <AskIsland room={room} disabled={preview} />}
            {tab === "guestbook" && <Guestbook roomId={room.id} disabled={preview} />}
          </div>

          {swapWith && !preview && (
            <section className="swap-card">
              <h2>Swap day</h2>
              <p>
                Today {p.name} is paired with <b>{swapWith.profile.name}</b>. Their visitors get pointed here, and the signpost on this island points there.
              </p>
              <button className="ghost small" onClick={() => onVisit(swapWith.slug)}>
                Visit {swapWith.profile.name}
              </button>
            </section>
          )}
          {neighbours.length > 0 && !preview && (
            <section className="neighbours">
              <h2>Neighbours worth meeting</h2>
              <ul>
                {neighbours.map(({ r, why }) => (
                  <li key={r.id}>
                    <button onClick={() => onVisit(r.slug)}>
                      <b>{r.profile.name}</b>
                      <span>{r.profile.tagline}</span>
                      <em>{why}</em>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="portfolio-url">{link.replace(/^https?:\/\//, "")}</p>
        </div>
      </article>
      {listing && <CollectionPicker room={room} onClose={() => setListing(false)} />}
      {card && <CardReveal room={room} rooms={rooms} art={card.entry.art || null} variant={card.entry.variant} facts={card.entry.facts} isNew={card.isNew} onClose={() => setCard(null)} />}
    </div>
  );
}

function Guestbook({ roomId, disabled }: { roomId: string; disabled?: boolean }) {
  const [entries, setEntries] = useState<{ id: string; name: string; text: string; created_at: string }[] | null>(null);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/guestbook?room=${roomId}`)
      .then((r) => r.json())
      .then((j) => setEntries(j.entries ?? []))
      .catch(() => setEntries([]));
  }, [roomId]);
  async function sign(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const res = await fetch("/api/guestbook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, name, text }) });
    const j = await res.json();
    if (!res.ok) return setErr(j.error ?? "Your note was not saved. Try again.");
    setEntries((es) => [j.entry, ...(es ?? [])]);
    setText("");
  }
  return (
    <div className="guestbook">
      {!disabled && (
        <form onSubmit={sign}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} required aria-label="Your name" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Leave a note for the owner" maxLength={200} required aria-label="Your note" />
          <button className="lit small">Sign the guestbook</button>
          {err && <p className="err">{err}</p>}
        </form>
      )}
      {entries === null ? null : entries.length === 0 ? (
        <p className="empty">Nobody has signed yet. Be the first.</p>
      ) : (
        <ul>
          {entries.map((e) => (
            <li key={e.id}>
              <p>{e.text}</p>
              <span>{e.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- ask the island ---------- */

type Q = { id: string; name: string | null; text: string; answer: string | null; answeredBy: "profile" | "owner" | "agent" | null; at: string };

function AskIsland({ room, disabled }: { room: PublicRoom; disabled?: boolean }) {
  const p = room.profile;
  const first = p.owner?.split(" ")[0] ?? p.name;
  const [data, setData] = useState<{ board: Q[]; mine: Q[] } | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const visitor = () => localStorage.getItem("vt_visitor") ?? "";
  const load = async () => {
    const r = await fetch(`/api/questions?room=${encodeURIComponent(room.id)}&visitor=${encodeURIComponent(visitor())}`).catch(() => null);
    if (r?.ok) setData(await r.json());
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr(null);
    let v = visitor();
    if (!v) {
      v = crypto.randomUUID();
      localStorage.setItem("vt_visitor", v);
    }
    const r = await fetch("/api/questions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomId: room.id, visitor: v, name: localStorage.getItem("vt_name"), text }),
    }).catch(() => null);
    setBusy(false);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) {
      sound.play("error", 0.5);
      return setErr(j.error ?? "Your question was not sent. Try again.");
    }
    setText("");
    sound.play(j.question?.answer ? "chime" : "toss", 0.5);
    load();
  }
  const by = (q: Q) => (q.answeredBy === "agent" ? `${first}'s AI agent` : q.answeredBy === "profile" ? `${p.name}'s profile` : first);
  const mine = data?.mine ?? [];
  const board = (data?.board ?? []).filter((q) => !mine.some((m) => m.id === q.id));
  return (
    <div className="ask">
      <form onSubmit={ask} className="ask-form">
        <label htmlFor="ask-q">
          Ask {first} anything. If the profile already says it, you get the answer at once. Otherwise {first} or their AI agent answers, and you hear about it the moment they do.
        </label>
        <div className="ask-row">
          <input id="ask-q" value={text} onChange={(e) => setText(e.target.value)} maxLength={280} placeholder={p.price ? "e.g. How much does it cost?" : "e.g. Do you work with startups?"} disabled={disabled} />
          <button className="lit" disabled={disabled || busy || text.trim().length < 4}>
            Ask
          </button>
        </div>
        {err && <p className="form-err" role="alert">{err}</p>}
      </form>
      {mine.length > 0 && (
        <section>
          <h3>Your questions</h3>
          <ul className="qa">
            {mine.map((q) => (
              <QItem key={q.id} q={q} by={by(q)} mine />
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3>Answered on this island</h3>
        {board.length ? (
          <ul className="qa">
            {board.map((q) => (
              <QItem key={q.id} q={q} by={by(q)} />
            ))}
          </ul>
        ) : (
          <p className="empty">No public answers yet. Be the first to ask.</p>
        )}
      </section>
    </div>
  );
}

function QItem({ q, by, mine }: { q: Q; by: string; mine?: boolean }) {
  return (
    <li className={`qa-item${q.answer ? "" : " is-waiting"}`}>
      <p className="qa-q">
        <b>{mine ? "You" : (q.name ?? "A visitor")}</b> {q.text}
      </p>
      {q.answer ? (
        <p className={`qa-a by-${q.answeredBy}`}>
          <span className="qa-by">{by}</span> {q.answer}
        </p>
      ) : (
        <p className="qa-a waiting">Waiting for an answer</p>
      )}
    </li>
  );
}
