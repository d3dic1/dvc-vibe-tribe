"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRoom } from "@/lib/rooms";
import type { SocialLayer } from "./world/SocialLayers";
import { meetupLive } from "./world/SocialLayers";
import { sound } from "./world/audio";
import { visitor } from "./IslandLife";

/**
 * Bringing visitors together, on the screen side: following islands, boosting launches, meetups,
 * polls, island chat, sharing and embedding, collections, friends and the mailbox.
 */

export type Friend = { id: string; name: string; state: "friends" | "asked" | "incoming" };
export type SocialState = SocialLayer & { following?: string[]; friends?: Friend[]; unread?: number };

const myName = () => localStorage.getItem("vt_name");
async function post<T = Record<string, unknown>>(url: string, body: Record<string, unknown>): Promise<T & { ok: boolean; error?: string }> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : { error: "You're offline. Try again." };
  return { ...j, ok: Boolean(r?.ok) };
}
const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/* ---------- following ---------- */

export function FollowButton({ room, following, onChange, disabled }: { room: PublicRoom; following: boolean; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    const j = await post<{ following: string[] }>("/api/follow", { visitor: visitor(), roomId: room.id, on: !following });
    setBusy(false);
    if (j.ok) {
      sound.play(following ? "select" : "chime", 0.5);
      onChange(j.following);
    }
  }
  return (
    <button className={`ghost follow-btn${following ? " on" : ""}`} aria-pressed={following} onClick={toggle} disabled={busy || disabled}>
      {following ? "Following" : "Follow"}
    </button>
  );
}

/* ---------- boosting a launch ---------- */

const boosted = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem("vt_boosted") ?? "[]"));
  } catch {
    return new Set<string>();
  }
};
export function BoostButton({ id, boosts, disabled }: { id: string; boosts: number; disabled?: boolean }) {
  const [n, setN] = useState(boosts);
  const [mine, setMine] = useState(false);
  useEffect(() => setMine(boosted().has(id)), [id]);
  async function go() {
    if (mine) return;
    const j = await post<{ boosts: number }>("/api/boost", { visitor: visitor(), updateId: id });
    if (!j.ok) return;
    const s = boosted();
    s.add(id);
    localStorage.setItem("vt_boosted", JSON.stringify([...s].slice(-200)));
    setMine(true);
    setN(j.boosts);
    sound.play("pluck", 0.5);
  }
  return (
    <button className={`boost-btn${mine ? " on" : ""}`} onClick={go} disabled={disabled || mine} aria-pressed={mine} title="Boosting makes this launch's light taller on the map">
      {mine ? "Boosted" : "Boost"} {n > 0 && <span>{n}</span>}
    </button>
  );
}

/* ---------- what's happening on the island: stall, mood, meetups, poll ---------- */

type Meetup = { id: string; roomId: string; title: string; at: string; minutes: number; going: number; names: string[]; mine?: boolean };
type Poll = { id: string; question: string; options: string[]; counts: number[]; total: number; mine: number | null; closed: boolean };

export function IslandHappenings({ room, social, disabled }: { room: PublicRoom; social: SocialState | null; disabled?: boolean }) {
  const [meets, setMeets] = useState<Meetup[]>([]);
  const [poll, setPoll] = useState<Poll | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const stall = social?.stalls[room.id];
  const mood = social?.moods[room.id];
  const hasMeet = social?.meetups.some((m) => m.roomId === room.id);
  const hasPoll = social?.polls.some((p) => p.roomId === room.id);
  useEffect(() => {
    if (disabled) return;
    const v = encodeURIComponent(visitor());
    fetch(`/api/meetups?room=${room.id}&visitor=${v}`)
      .then((r) => r.json())
      .then((j) => setMeets(j.meetups ?? []))
      .catch(() => {});
    fetch(`/api/polls?room=${room.id}&visitor=${v}`)
      .then((r) => r.json())
      .then((j) => setPoll(j.poll ?? null))
      .catch(() => {});
  }, [room.id, disabled, hasMeet, hasPoll]);
  async function rsvp(m: Meetup) {
    setErr(null);
    const j = await post<{ meetups: Meetup[] }>("/api/meetups", { visitor: visitor(), name: myName(), meetupId: m.id, going: !m.mine });
    if (!j.ok) return setErr(j.error ?? "That didn't save. Try again.");
    setMeets(j.meetups);
    if (!m.mine) sound.play("chime", 0.5);
  }
  async function vote(i: number) {
    if (!poll) return;
    setErr(null);
    const j = await post<{ poll: Poll }>("/api/polls", { visitor: visitor(), pollId: poll.id, choice: i });
    if (!j.ok) return setErr(j.error ?? "Your vote didn't count. Try again.");
    setPoll(j.poll);
    sound.play("pluck", 0.4);
  }
  const first = room.profile.owner?.split(" ")[0] ?? room.profile.name;
  if (!stall && !mood && !meets.length && !poll) return null;
  return (
    <section className="happenings" aria-label={`On ${room.profile.name} now`}>
      {mood && (
        <p className={`mood-line ${mood}`}>
          {first} is {mood === "focus" ? "heads down, building" : mood === "open" ? "open to chat" : "away for now"}.
        </p>
      )}
      {stall && (
        <div className="stall-card">
          <b>Tonight&apos;s offer</b>
          <p>
            {stall.offer}
            {stall.url && (
              <>
                {" "}
                <a href={stall.url} target="_blank" rel="noopener noreferrer">
                  Get it
                </a>
              </>
            )}
          </p>
          <span className="muted">The stall opens on the island after dusk, until {new Date(stall.until).toLocaleDateString(undefined, { day: "numeric", month: "short" })}.</span>
        </div>
      )}
      {meets.map((m) => {
        const live = meetupLive(m);
        return (
          <div key={m.id} className={`meet-card${live ? " live" : ""}`}>
            <b>{live ? "Meetup on now" : `Meetup, ${when(m.at)}`}</b>
            <p>
              {m.title} <span className="muted">({m.minutes} min, on the island; island chat opens for everyone standing there)</span>
            </p>
            <p className="muted">{m.going ? `${m.going} going${m.names.length ? `: ${m.names.join(", ")}` : ""}` : "Nobody has said they're coming yet."}</p>
            {!disabled && (
              <button className={m.mine ? "ghost small" : "lit small"} onClick={() => rsvp(m)}>
                {m.mine ? "Not coming after all" : "I'm coming"}
              </button>
            )}
          </div>
        );
      })}
      {poll && (
        <div className="poll-card">
          <b>{poll.closed ? "Poll (closed)" : `${first} asks`}</b>
          <p>{poll.question}</p>
          <ul>
            {poll.options.map((o, i) => {
              const pct = poll.total ? Math.round((poll.counts[i] / poll.total) * 100) : 0;
              const showResult = poll.mine !== null || poll.closed;
              return (
                <li key={o}>
                  <button onClick={() => vote(i)} disabled={disabled || poll.closed} aria-pressed={poll.mine === i} className={poll.mine === i ? "on" : ""} aria-label={showResult ? `${o}, ${pct}%` : o}>
                    <span className="poll-bar" style={{ width: showResult ? `${pct}%` : 0 }} />
                    <span className="poll-label">{o}</span>
                    {showResult && <span className="poll-pct">{pct}%</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <span className="muted">
            {poll.total} {poll.total === 1 ? "vote" : "votes"}
            {poll.mine !== null && !poll.closed ? ". Tap another answer to change yours." : ""}
          </span>
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </section>
  );
}

/* ---------- sharing and embedding ---------- */

export function ShareMenu({ room, link, onClose, onList }: { room: PublicRoom; link: string; onClose: () => void; onList?: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [native, setNative] = useState(false);
  useEffect(() => setNative(typeof navigator.share === "function"), []);
  const text = `${room.profile.name}: ${room.profile.tagline}`;
  const u = encodeURIComponent(link);
  const t = encodeURIComponent(text);
  const embed = `<iframe src="${link.replace(/\/p\//, "/embed/")}" width="360" height="420" style="border:0;border-radius:16px" title="${room.profile.name.replace(/"/g, "")} on Vibe Tribe" loading="lazy"></iframe>`;
  const copy = (what: string, s: string) =>
    navigator.clipboard.writeText(s).then(() => {
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <div className="share-menu" role="dialog" aria-label={`Share ${room.profile.name}`}>
      <div className="share-row">
        <a href={`https://x.com/intent/post?text=${t}&url=${u}`} target="_blank" rel="noopener noreferrer">
          X
        </a>
        <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${u}`} target="_blank" rel="noopener noreferrer">
          LinkedIn
        </a>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noopener noreferrer">
          WhatsApp
        </a>
        <a href={`https://www.facebook.com/sharer/sharer.php?u=${u}`} target="_blank" rel="noopener noreferrer">
          Facebook
        </a>
        {native && <button onClick={() => navigator.share({ title: room.profile.name, text, url: link }).catch(() => {})}>More</button>}
      </div>
      <button className="ghost small" onClick={() => copy("link", link)}>
        {copied === "link" ? "Link copied" : "Copy link"}
      </button>
      <label className="embed-box">
        <span>Embed this island on your site</span>
        <textarea readOnly value={embed} rows={3} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <button className="ghost small" onClick={() => copy("embed", embed)}>
        {copied === "embed" ? "Embed code copied" : "Copy embed code"}
      </button>
      {onList && (
        <button className="ghost small" onClick={onList}>
          Add to a collection
        </button>
      )}
    </div>
  );
}

/* ---------- collections ---------- */

type Collection = { id: string; slug: string; title: string; note: string | null; curator: string | null; roomIds: string[]; updatedAt: string };

function useCollections() {
  const [list, setList] = useState<Collection[] | null>(null);
  const load = () =>
    fetch(`/api/collections?visitor=${encodeURIComponent(visitor())}`)
      .then((r) => r.json())
      .then((j) => setList(j.collections ?? []))
      .catch(() => setList([]));
  useEffect(() => {
    load();
  }, []);
  return { list, load };
}

export function CollectionPicker({ room, onClose }: { room: PublicRoom; onClose: () => void }) {
  const { list, load } = useCollections();
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState<string[] | null>(null);
  async function toggle(c: Collection) {
    setMsg(null);
    const has = c.roomIds.includes(room.id);
    const ids = has ? c.roomIds.filter((x) => x !== room.id) : [...c.roomIds, room.id];
    if (ids.length < 2) return setMsg("A collection needs at least two islands. Delete it from your passport instead.");
    const j = await post("/api/collections", { visitor: visitor(), id: c.id, title: c.title, note: c.note, curator: c.curator, roomIds: ids });
    if (!j.ok) return setMsg(j.error ?? "That didn't save.");
    load();
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    // a new list starts with this island; it goes public once it has a second one
    setPending([room.id]);
    setMsg(`Now open another island and add it to “${title.trim()}”.`);
    localStorage.setItem("vt_pending_list", JSON.stringify({ title: title.trim(), roomIds: [room.id] }));
  }
  const draft = (() => {
    try {
      return JSON.parse(localStorage.getItem("vt_pending_list") ?? "null") as { title: string; roomIds: string[] } | null;
    } catch {
      return null;
    }
  })();
  async function finishDraft() {
    if (!draft) return;
    const j = await post<{ slug: string }>("/api/collections", { visitor: visitor(), title: draft.title, curator: myName(), roomIds: [...draft.roomIds, room.id] });
    if (!j.ok) return setMsg(j.error ?? "That didn't save.");
    localStorage.removeItem("vt_pending_list");
    setMsg(`Saved. Your collection is public at /c/${j.slug}`);
    sound.play("chime", 0.5);
    load();
  }
  return (
    <div className="card-wrap list-wrap" role="dialog" aria-modal="true" aria-label="Add to a collection" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="list-sheet">
        <h2>Add {room.profile.name} to a collection</h2>
        <p className="muted">Collections are public lists of islands with their own link, like “Best AI tools” or “Makers in Lisbon”. Anyone can take the tour.</p>
        {draft && !draft.roomIds.includes(room.id) && (
          <button className="lit" onClick={finishDraft}>
            Add to “{draft.title}” and publish it
          </button>
        )}
        {list === null ? (
          <p className="muted">Loading your collections</p>
        ) : (
          list.length > 0 && (
            <ul className="list-pick">
              {list.map((c) => (
                <li key={c.id}>
                  <label>
                    <input type="checkbox" checked={c.roomIds.includes(room.id)} onChange={() => toggle(c)} />
                    {c.title} <span className="muted">({c.roomIds.length} islands)</span>
                  </label>
                </li>
              ))}
            </ul>
          )
        )}
        {!pending && !(draft && !draft.roomIds.includes(room.id)) && (
          <form onSubmit={create} className="list-new">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New collection, e.g. Tools for makers" maxLength={60} minLength={3} required aria-label="New collection title" />
            <button className="ghost small">Start it</button>
          </form>
        )}
        {msg && (
          <p className="muted" role="status">
            {msg}
          </p>
        )}
        <button className="ghost small" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

export function ListsPage({ rooms, onGo }: { rooms: PublicRoom[]; onGo: (id: string) => void }) {
  const { list, load } = useCollections();
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const [copied, setCopied] = useState<string | null>(null);
  async function remove(id: string) {
    await post("/api/collections", { action: "delete", visitor: visitor(), id });
    load();
  }
  return (
    <div className="pp-social">
      <p className="pp-note">Your public lists of islands. Add an island from its profile with “Add to collection”.</p>
      {list?.length === 0 && <p className="pp-note">No collections yet.</p>}
      {list?.map((c) => (
        <div key={c.id} className="pp-list">
          <b>{c.title}</b>
          <p>
            {c.roomIds.map((id, i) => (
              <span key={id}>
                {i > 0 && ", "}
                <button className="linkish" onClick={() => onGo(id)}>
                  {byId.get(id)?.profile.name ?? "an island"}
                </button>
              </span>
            ))}
          </p>
          <a href={`/c/${c.slug}`}>Open its page</a>{" "}
          <button
            className="linkish"
            onClick={() =>
              navigator.clipboard.writeText(`${location.origin}/c/${c.slug}`).then(() => {
                setCopied(c.id);
                setTimeout(() => setCopied(null), 1600);
              })
            }
          >
            {copied === c.id ? "Copied" : "Copy link"}
          </button>{" "}
          <button className="linkish" onClick={() => remove(c.id)}>
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------- following, in the passport ---------- */

export function FollowingPage({ rooms, following, onGo, onChange }: { rooms: PublicRoom[]; following: string[]; onGo: (id: string) => void; onChange: (ids: string[]) => void }) {
  const list = following.map((id) => rooms.find((r) => r.id === id)).filter((r): r is PublicRoom => Boolean(r));
  async function stop(id: string) {
    const j = await post<{ following: string[] }>("/api/follow", { visitor: visitor(), roomId: id, on: false });
    if (j.ok) onChange(j.following);
  }
  return (
    <div className="pp-social">
      <p className="pp-note">When an island you follow launches, rebuilds or schedules a meetup, a paper plane brings you the news.</p>
      {!list.length && <p className="pp-note">You don&apos;t follow any islands yet. Press Follow on a profile.</p>}
      {list.map((r) => (
        <div key={r.id} className="pp-list">
          <button className="linkish" onClick={() => onGo(r.id)}>
            <b>{r.profile.name}</b>
          </button>
          <p>{r.updates[0] ? `Latest: ${r.updates[0].text} (${ago(r.updates[0].at)})` : r.profile.tagline}</p>
          <button className="linkish" onClick={() => stop(r.id)}>
            Unfollow
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------- friends and the mailbox ---------- */

type Mail = { id: string; from: string; to: string; fromName: string | null; text: string; at: string; mine: boolean; unread: boolean };

export function MailPage({ friends, onChange, others }: { friends: Friend[]; onChange: () => void; others: { id: string; name: string | null }[] }) {
  const [mail, setMail] = useState<Mail[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const load = () =>
    fetch(`/api/messages?visitor=${encodeURIComponent(visitor())}`)
      .then((r) => r.json())
      .then((j) => setMail(j.messages ?? []))
      .catch(() => setMail([]));
  useEffect(() => {
    load();
  }, []);
  const threads = useMemo(() => {
    const m = new Map<string, Mail[]>();
    for (const x of mail ?? []) {
      const other = x.mine ? x.to : x.from;
      m.set(other, [...(m.get(other) ?? []), x]);
    }
    return m;
  }, [mail]);
  const nameOf = (id: string) => friends.find((f) => f.id === id)?.name ?? threads.get(id)?.find((x) => !x.mine)?.fromName ?? others.find((o) => o.id === id)?.name ?? "A visitor";
  async function answer(id: string, yes: boolean) {
    await post("/api/friends", { action: "answer", visitor: visitor(), name: myName(), other: id, yes });
    onChange();
  }
  async function unfriend(id: string) {
    await post("/api/friends", { action: "remove", visitor: visitor(), other: id });
    onChange();
  }
  async function openThread(id: string) {
    setOpen(id);
    setErr(null);
    if (threads.get(id)?.some((x) => x.unread)) {
      await post("/api/messages", { action: "read", visitor: visitor(), from: id });
      load();
      onChange();
    }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!open) return;
    setErr(null);
    const j = await post("/api/messages", { action: "send", visitor: visitor(), name: myName(), to: open, text });
    if (!j.ok) return setErr(j.error ?? "Your message didn't send.");
    setText("");
    sound.play("whoosh", 0.4);
    load();
  }
  const incoming = friends.filter((f) => f.state === "incoming");
  const mates = friends.filter((f) => f.state === "friends");
  const people = [...new Set([...mates.map((f) => f.id), ...threads.keys()])];
  return (
    <div className="pp-social">
      {incoming.map((f) => (
        <div key={f.id} className="pp-list incoming">
          <b>{f.name} wants to be friends</b>
          <p>
            <button className="lit small" onClick={() => answer(f.id, true)}>
              Accept
            </button>{" "}
            <button className="ghost small" onClick={() => answer(f.id, false)}>
              Decline
            </button>
          </p>
        </div>
      ))}
      {open ? (
        <div className="thread">
          <button className="linkish" onClick={() => setOpen(null)}>
            Back to everyone
          </button>
          <h3>{nameOf(open)}</h3>
          <ul>
            {[...(threads.get(open) ?? [])].reverse().map((m) => (
              <li key={m.id} className={m.mine ? "mine" : ""}>
                <p>{m.text}</p>
                <span>{ago(m.at)}</span>
              </li>
            ))}
          </ul>
          <form onSubmit={send}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} required placeholder={mates.some((f) => f.id === open) ? "Write back" : "Say hello (one short note until you're friends)"} aria-label="Message" />
            <button className="lit small">Send</button>
          </form>
          {err && <p className="err">{err}</p>}
          {mates.some((f) => f.id === open) && (
            <button className="linkish" onClick={() => unfriend(open).then(() => setOpen(null))}>
              Remove friend
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="pp-note">Tap a visitor on the map to add them as a friend or send a hello. Friends&apos; names glow gold and you can write to them any time.</p>
          {!people.length && <p className="pp-note">No friends or messages yet.</p>}
          {people.map((id) => {
            const t = threads.get(id) ?? [];
            const unread = t.filter((x) => x.unread).length;
            const online = others.some((o) => o.id === id);
            return (
              <button key={id} className="pp-thread" onClick={() => openThread(id)}>
                <b>
                  {nameOf(id)}
                  {mates.some((f) => f.id === id) && <span className="tag-friend">friend</span>}
                  {online && <span className="tag-online">on the map</span>}
                </b>
                <span>{t[0] ? `${t[0].mine ? "You: " : ""}${t[0].text}` : "Say hello"}</span>
                {unread > 0 && <em>{unread}</em>}
              </button>
            );
          })}
          {friends.some((f) => f.state === "asked") && (
            <p className="pp-note">Waiting for: {friends.filter((f) => f.state === "asked").map((f) => f.name).join(", ")}.</p>
          )}
        </>
      )}
    </div>
  );
}

/** in a visitor's tribe sheet: add them as a friend, or send a hello */
export function FriendBar({ who, name, friend, onChange }: { who: string; name: string | null; friend: Friend | undefined; onChange: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  async function ask() {
    const j = await post<{ state: string }>("/api/friends", { action: "ask", visitor: visitor(), name: myName(), to: who, toName: name });
    if (!j.ok) return setMsg(j.error ?? "That didn't go through.");
    setMsg(j.state === "friends" ? `You and ${name ?? "they"} are friends now.` : `Friend request sent to ${name ?? "them"}.`);
    sound.play("chime", 0.5);
    onChange();
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const j = await post("/api/messages", { action: "send", visitor: visitor(), name: myName(), to: who, text });
    if (!j.ok) return setMsg(j.error ?? "Your note didn't send.");
    setText("");
    setWriting(false);
    setMsg("Sent. It lands in their passport mailbox as a paper plane.");
    sound.play("whoosh", 0.4);
  }
  return (
    <div className="friend-bar">
      {friend?.state === "friends" ? (
        <span className="tag-friend">Friends</span>
      ) : friend?.state === "asked" ? (
        <span className="muted">Friend request sent</span>
      ) : (
        <button className="ghost small" onClick={ask}>
          {friend?.state === "incoming" ? "Accept friend request" : "Add friend"}
        </button>
      )}
      <button className="ghost small" onClick={() => setWriting((w) => !w)} aria-expanded={writing}>
        {friend?.state === "friends" ? "Write" : "Say hello"}
      </button>
      {writing && (
        <form onSubmit={send}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={friend?.state === "friends" ? 300 : 140} required autoFocus placeholder={`A note for ${name ?? "them"}`} aria-label="Your note" />
          <button className="lit small">Send</button>
        </form>
      )}
      {msg && (
        <p className="muted" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

/* ---------- island chat: everyone standing on the same island ---------- */

export type ChatLine = { actor: string; name: string | null; text: string; at: string; roomId: string | null };
export const chatBus = new EventTarget();

export function IslandChat({ room, live, others, onSaid }: { room: PublicRoom; live: boolean; others: number; onSaid: (text: string) => void }) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [open, setOpen] = useState(live);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [fresh, setFresh] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const me = visitor().slice(0, 8);
  useEffect(() => {
    setLines([]);
    fetch(`/api/chat?room=${room.id}`)
      .then((r) => r.json())
      .then((j) => setLines((j.lines ?? []).map((l: Omit<ChatLine, "roomId">) => ({ ...l, roomId: room.id }))))
      .catch(() => {});
    const on = (e: Event) => {
      const l = (e as CustomEvent<ChatLine>).detail;
      if (l.roomId !== room.id) return;
      setLines((ls) => [...ls.slice(-30), l]);
      setFresh((f) => f + 1);
    };
    chatBus.addEventListener("line", on);
    return () => chatBus.removeEventListener("line", on);
  }, [room.id]);
  useEffect(() => {
    if (live) setOpen(true);
  }, [live]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lines, open]);
  useEffect(() => {
    if (open) setFresh(0);
  }, [open, fresh]);
  async function say(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const t = text.trim();
    if (!t) return;
    const j = await post("/api/chat", { visitor: visitor(), name: myName(), roomId: room.id, text: t });
    if (!j.ok) return setErr(j.error ?? "That didn't send.");
    setText("");
    setLines((ls) => [...ls.slice(-30), { actor: me, name: myName(), text: t, at: new Date().toISOString(), roomId: room.id }]);
    onSaid(t);
  }
  if (!open)
    return (
      <button className={`chat-pill${lines.length ? " has" : ""}`} onClick={() => setOpen(true)}>
        Island chat{others > 0 ? `, ${others} here` : ""}
        {fresh > 0 && <em>{fresh}</em>}
      </button>
    );
  return (
    <div className="island-chat" role="region" aria-label={`Chat on ${room.profile.name}`}>
      <header>
        <b>{live ? `Meetup on ${room.profile.name}` : `Chat on ${room.profile.name}`}</b>
        <span className="muted">{others > 0 ? `${others} other ${others === 1 ? "visitor" : "visitors"} here` : "Only you here right now"}</span>
        <button className="close" onClick={() => setOpen(false)} aria-label="Close chat">
          ×
        </button>
      </header>
      <ol ref={list} aria-live="polite">
        {lines.length === 0 && <li className="muted">Say hi. Anyone standing on this island sees it, for the next hour.</li>}
        {lines.map((l, i) => (
          <li key={`${l.at}${i}`} className={l.actor === me ? "mine" : ""}>
            <b>{l.actor === me ? "You" : (l.name ?? "A visitor")}</b> {l.text}
          </li>
        ))}
      </ol>
      <form onSubmit={say}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={140} placeholder="Say something" aria-label="Chat message" onKeyDown={(e) => e.stopPropagation()} />
        <button className="lit small" disabled={!text.trim()}>
          Send
        </button>
      </form>
      {err && <p className="err">{err}</p>}
    </div>
  );
}
