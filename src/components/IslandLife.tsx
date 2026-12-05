"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicRoom } from "@/lib/rooms";
import { sound } from "./world/audio";

/**
 * The parts of an island that make it feel lived in: its diary, a demo you can try,
 * the supporter wall, the owner's lantern and bell, the launch countdown and the spoken intro.
 */

export const visitor = () => (typeof window === "undefined" ? "" : (localStorage.getItem("vt_visitor") ?? ""));
const myName = () => localStorage.getItem("vt_name");

/* ---------- launch countdowns ---------- */

export function loadReminders(): Record<string, { at: string; text: string }> {
  try {
    return JSON.parse(localStorage.getItem("vt_reminders") ?? "{}");
  } catch {
    return {};
  }
}
export function saveReminders(r: Record<string, { at: string; text: string }>) {
  localStorage.setItem("vt_reminders", JSON.stringify(r));
}

export function countdown(at: string, nowMs = Date.now()) {
  const ms = Date.parse(at) - nowMs;
  if (ms <= 0) return "Launching now";
  const d = Math.floor(ms / 864e5);
  const h = Math.floor((ms % 864e5) / 36e5);
  const m = Math.floor((ms % 36e5) / 6e4);
  const s = Math.floor((ms % 6e4) / 1000);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function LaunchSoon({ room, disabled }: { room: PublicRoom; disabled?: boolean }) {
  const launch = room.launch;
  const [, tick] = useState(0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!launch) return;
    setOn(Boolean(loadReminders()[room.id]));
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [launch, room.id]);
  if (!launch) return null;
  function toggle() {
    const r = loadReminders();
    if (r[room.id]) delete r[room.id];
    else r[room.id] = { at: launch!.at, text: launch!.text };
    saveReminders(r);
    setOn(Boolean(r[room.id]));
    sound.play("chime", 0.4);
  }
  const when = new Date(launch.at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="launch-soon">
      <div>
        <b>{countdown(launch.at)}</b>
        <span>
          {launch.text} <time dateTime={launch.at}>{when}</time>
        </span>
      </div>
      {!disabled && (
        <button className={on ? "ghost small" : "lit small"} onClick={toggle} aria-pressed={on}>
          {on ? "Reminder set" : "Remind me"}
        </button>
      )}
    </div>
  );
}

/* ---------- the owner's lantern and the bell ---------- */

export function OwnerBell({ room, online, disabled }: { room: PublicRoom; online: boolean; disabled?: boolean }) {
  const first = room.profile.owner?.split(" ")[0] ?? "The owner";
  const [msg, setMsg] = useState<string | null>(null);
  if (!online) return null;
  async function ring() {
    setMsg(null);
    sound.play("glass", 0.8);
    const r = await fetch("/api/bell", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "ring", roomId: room.id, visitor: visitor(), name: myName() }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setMsg(r?.ok ? `Rang. If ${first} is at the desk, they'll wave back.` : (j.error ?? "The bell didn't ring. Try again."));
  }
  return (
    <div className="owner-lantern">
      <span className="lantern-dot" aria-hidden />
      <span>{first} is on Vibe Tribe right now. Their lantern is lit.</span>
      {!disabled && (
        <button className="ghost small" onClick={ring}>
          Ring the bell
        </button>
      )}
      {msg && <em role="status">{msg}</em>}
    </div>
  );
}

/* ---------- the spoken intro ---------- */

export function IntroButton({ room }: { room: PublicRoom }) {
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  if (!room.hasIntro) return null;
  function toggle() {
    if (!audio.current) {
      audio.current = new Audio(`/api/intro?room=${encodeURIComponent(room.id)}`);
      audio.current.onended = () => setPlaying(false);
    }
    if (playing) {
      audio.current.pause();
      setPlaying(false);
    } else {
      audio.current.currentTime = 0;
      audio.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  }
  return (
    <button className="ghost intro-btn" onClick={toggle} aria-pressed={playing}>
      <span className={`intro-wave${playing ? " on" : ""}`} aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
      {playing ? "Stop" : `Hear ${room.profile.owner?.split(" ")[0] ?? "the owner"}`}
    </button>
  );
}

/* ---------- testimonials ---------- */

export function Testimonials({ room }: { room: PublicRoom }) {
  const list = room.profile.testimonials ?? [];
  if (!list.length) return null;
  return (
    <section className="testimonials">
      <h2>What customers say</h2>
      <ul>
        {list.map((t) => (
          <li key={t.quote}>
            <blockquote>{t.quote}</blockquote>
            <span>{t.who}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- diary ---------- */

type Entry = { at: string; lines: string[]; kind: "opened" | "changed" | "launch" };

export function DiaryTab({ room }: { room: PublicRoom }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  useEffect(() => {
    fetch(`/api/diary?room=${encodeURIComponent(room.id)}`)
      .then((r) => r.json())
      .then((j) => setEntries(j.entries ?? []))
      .catch(() => setEntries([]));
  }, [room.id]);
  if (entries === null) return <p className="empty">Opening the diary…</p>;
  if (!entries.length) return <p className="empty">The diary is still blank.</p>;
  return (
    <ol className="diary">
      {[...entries].reverse().map((e, i) => (
        <li key={`${e.at}-${i}`} className={`diary-${e.kind}`}>
          <time dateTime={e.at}>{new Date(e.at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</time>
          {e.lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </li>
      ))}
    </ol>
  );
}

/* ---------- a demo you can try in the room ---------- */

export function youtubeId(url: string) {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function DemoTab({ room }: { room: PublicRoom }) {
  const demo = room.profile.demo;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [room.id]);
  if (!demo) return <p className="empty">{room.profile.name} hasn&apos;t added a demo yet.</p>;
  const yt = youtubeId(demo.url);
  const src = yt ? `https://www.youtube-nocookie.com/embed/${yt}?rel=0` : demo.url;
  return (
    <div className="demo">
      {open ? (
        <div className={`demo-frame${yt ? " video" : ""}`}>
          <iframe
            src={src}
            title={demo.label ?? `${room.profile.name} demo`}
            sandbox={yt ? undefined : "allow-scripts allow-same-origin allow-forms allow-popups"}
            allow={yt ? "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" : undefined}
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      ) : (
        <button className="demo-start" onClick={() => setOpen(true)}>
          <svg viewBox="0 0 40 40" aria-hidden>
            <circle cx="20" cy="20" r="18" />
            <path d="M16 12 L29 20 L16 28 Z" />
          </svg>
          <b>{demo.label ?? (yt ? "Play the video" : "Try it here")}</b>
          <span>{yt ? "Plays right here in the room" : "Opens inside the room. Nothing to install."}</span>
        </button>
      )}
      <p className="demo-out">
        {yt ? "Prefer YouTube?" : "If it stays blank, the site doesn't allow frames."}{" "}
        <a href={demo.url} target="_blank" rel="noopener noreferrer">
          Open it in a new tab
        </a>
      </p>
    </div>
  );
}

/* ---------- coins and the supporter wall ---------- */

type Wall = { total: number; people: number; top: { name: string | null; total: number }[]; notes: { name: string | null; amount: number; note: string; created_at: string; thanked_at: string | null }[] };

export function SupportTab({ room, disabled }: { room: PublicRoom; disabled?: boolean }) {
  const [wall, setWall] = useState<Wall | null>(null);
  const [coins, setCoins] = useState<number | null>(null);
  const [amount, setAmount] = useState(5);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => {
    fetch(`/api/supporters?room=${encodeURIComponent(room.id)}`)
      .then((r) => r.json())
      .then(setWall)
      .catch(() => setWall({ total: 0, people: 0, top: [], notes: [] }));
    if (!disabled)
      fetch(`/api/coins?visitor=${encodeURIComponent(visitor())}`)
        .then((r) => r.json())
        .then((j) => setCoins(j.balance ?? 0))
        .catch(() => setCoins(0));
  };
  useEffect(load, [room.id, disabled]); // eslint-disable-line react-hooks/exhaustive-deps
  async function giveCoins(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/coins", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "give", visitor: visitor(), name: myName(), roomId: room.id, amount, note }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setMsg({ ok: false, text: j.error ?? "The coins didn't go through. Try again." });
    sound.play("chime", 0.6);
    setCoins(j.balance);
    setNote("");
    setMsg({ ok: true, text: `You gave ${amount} ${amount === 1 ? "coin" : "coins"} to ${room.profile.name}.${note ? " Your note is on the wall." : ""}` });
    load();
  }
  const first = room.profile.owner?.split(" ")[0] ?? room.profile.name;
  return (
    <div className="support">
      {!disabled && (
        <form className="give" onSubmit={giveCoins}>
          <p>
            Coins are earned by exploring: stamp islands, collect cards, ask questions and come back each day. Give some to {room.profile.name} to show {first} you were here.
          </p>
          <div className="give-row" role="radiogroup" aria-label="How many coins">
            {[1, 5, 10, 25].map((n) => (
              <button type="button" key={n} role="radio" aria-checked={amount === n} className={amount === n ? "on" : ""} onClick={() => setAmount(n)} disabled={coins !== null && n > coins}>
                {n}
              </button>
            ))}
            <span className="purse">{coins === null ? "…" : `You have ${coins}`}</span>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Add a note for the wall (optional)" aria-label="Note" />
          <button className="lit small" disabled={busy || !coins}>
            Give {amount} {amount === 1 ? "coin" : "coins"}
          </button>
          {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}
        </form>
      )}
      <section className="wall">
        <h2>Supporter wall</h2>
        {!wall ? null : wall.total === 0 ? (
          <p className="empty">Nobody has given coins yet.{disabled ? "" : " Be the first name on the wall."}</p>
        ) : (
          <>
            <p className="wall-sum">
              {wall.total} coins from {wall.people} {wall.people === 1 ? "visitor" : "visitors"}
            </p>
            <ol className="wall-top">
              {wall.top.map((t, i) => (
                <li key={`${t.name}-${i}`}>
                  <b>{t.name ?? "A visitor"}</b> <span>{t.total}</span>
                </li>
              ))}
            </ol>
            {wall.notes.length > 0 && (
              <ul className="wall-notes">
                {wall.notes.map((n) => (
                  <li key={n.created_at}>
                    <p>{n.note}</p>
                    <span>
                      {n.name ?? "A visitor"}, {n.amount} {n.amount === 1 ? "coin" : "coins"}
                      {n.thanked_at && <em>, and {first} said thanks</em>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
