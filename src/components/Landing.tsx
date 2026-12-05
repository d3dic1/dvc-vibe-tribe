"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { PublicRoom } from "@/lib/rooms";
import { landing, type LandingStop } from "./world/landing";
import { AVATARS } from "./world/layout";
import { sound } from "./world/audio";

/**
 * The landing page is the world itself. The visitor scrolls and the airship flies them over the
 * archipelago, a stop per section. At the last stop a boarding pass hangs from the gondola on two
 * ropes: fill it in (as a guest or with a new account) and the same airship sets them down on the
 * plaza, with no page load in between.
 */

export type Boarding = { avatar: string; name: string; joined: boolean };

export function Landing({
  stops,
  byId,
  avatar,
  name,
  ready,
  onAvatar,
  onStop,
  onBoard,
}: {
  stops: LandingStop[];
  byId: Map<string, PublicRoom>;
  avatar: string;
  name: string | null;
  ready: boolean;
  onAvatar: (a: string) => void;
  onStop: (i: number) => void;
  onBoard: (b: Boarding) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pass = useRef<HTMLFormElement>(null);
  const ropes = useRef<SVGSVGElement>(null);
  const [stop, setStop] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [boarding, setBoarding] = useState(false);
  const [mode, setMode] = useState<"guest" | "join">("guest");
  const [n, setN] = useState(name ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const last = stops.length - 1;
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;

  // the page's scroll drives the airship
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () => {
      const p = el.scrollTop / Math.max(1, el.clientHeight);
      landing.p = p;
      const i = Math.max(0, Math.min(last, Math.round(p)));
      setStop((s) => (s === i ? s : i));
      setAtEnd(p > last - 0.35);
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    return () => el.removeEventListener("scroll", read);
  }, [last]);
  useEffect(() => {
    if (ready) onStopRef.current(stop);
  }, [stop, ready]);
  useEffect(() => {
    if (ready) scroller.current?.focus({ preventScroll: true });
  }, [ready]);

  // the boarding pass hangs from the gondola: follow it every frame, swinging a little
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const card = pass.current;
      const svg = ropes.current;
      if (!card || !svg) return;
      const W = window.innerWidth,
        H = window.innerHeight;
      const phone = W < 720;
      const r = card.getBoundingClientRect();
      const gx = landing.gx,
        gy = landing.gy;
      let x: number, y: number;
      if (phone) {
        x = 12;
        y = H - r.height - 12;
      } else {
        x = Math.max(16, Math.min(W - r.width - 16, gx - r.width / 2));
        y = Math.max(gy + 70, 80);
        y = Math.min(y, H - r.height - 16);
      }
      const t = performance.now() / 1000;
      const sway = Math.sin(t * 1.3) * 1.2 + Math.max(-4, Math.min(4, landing.speed * 3));
      card.style.transform = `translate(${x}px, ${y}px) rotate(${sway.toFixed(2)}deg)`;
      // two ropes from the gondola to the card's top corners
      const lines = svg.querySelectorAll("line");
      const ax = [x + 26, x + r.width - 26];
      lines.forEach((ln, i) => {
        ln.setAttribute("x1", String(gx + (i ? 9 : -9)));
        ln.setAttribute("y1", String(gy + 4));
        ln.setAttribute("x2", String(ax[i]));
        ln.setAttribute("y2", String(y + 6 + (i ? -1 : 1) * sway * 1.6));
      });
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  const goEnd = () => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };
  const next = () => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: (Math.round(el.scrollTop / el.clientHeight) + 1) * el.clientHeight, behavior: "smooth" });
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || boarding) return;
    const nm = n.trim().slice(0, 24);
    if (!nm) return setErr("Tell us what to call you.");
    setErr(null);
    sound.unlock();
    if (mode === "join") {
      const data = Object.fromEntries(new FormData(e.currentTarget));
      setBusy(true);
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: nm, username: data.username, email: data.email, password: data.password }),
      }).catch(() => null);
      setBusy(false);
      if (!res) return setErr("Could not reach Vibe Tribe. Check your connection and try again.");
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        sound.play("error", 0.5);
        return setErr(j.error ?? "Your account was not created. Try again.");
      }
    }
    sound.play("confirm", 0.6);
    setBoarding(true);
    onBoard({ avatar, name: nm, joined: mode === "join" });
  }

  const at = stops[stop];
  return (
    <div className={`landing${boarding ? " is-boarding" : ""}${ready ? " is-ready" : ""}`}>
      <div className="ld-top">
        <span className="ld-mark">Vibe Tribe</span>
        <nav>
          <Link className="ghost small" href="/login?next=/">
            Sign in
          </Link>
          {!atEnd && (
            <button className="ghost small" onClick={goEnd}>
              Skip to boarding
            </button>
          )}
        </nav>
      </div>

      <div className="ld-scroll" ref={scroller} tabIndex={-1} aria-label="Vibe Tribe, a tour by airship">
        {stops.map((s, i) => (
          <section key={i} className={`ld-sec${i === stop ? " is-here" : ""}`} aria-current={i === stop ? "step" : undefined}>
            <Stop stop={s} i={i} byId={byId} />
            {i === 0 && (
              <button className="ld-cue" onClick={next}>
                <span>Scroll to fly in</span>
                <i aria-hidden />
              </button>
            )}
          </section>
        ))}
      </div>

      {/* the route, as dots down the side */}
      <ol className="ld-route" aria-hidden>
        {stops.map((_, i) => (
          <li key={i} className={i < stop ? "done" : i === stop ? "now" : ""} />
        ))}
      </ol>

      <svg className="ld-ropes" ref={ropes} aria-hidden style={{ opacity: atEnd && !boarding ? 1 : 0 }}>
        <line />
        <line />
      </svg>
      <form ref={pass} className={`ld-pass${atEnd && !boarding ? " is-on" : ""}`} onSubmit={submit} aria-hidden={!atEnd} inert={!atEnd || boarding}>
        <div className="ld-pass-head">
          <b>Boarding pass</b>
          <span>Vibe Tribe airship, to the plaza</span>
        </div>
        <fieldset className="ld-who">
          <legend>Who is flying?</legend>
          <div className="ld-chars" role="radiogroup" aria-label="Characters">
            {AVATARS.map((a) => (
              <button
                type="button"
                key={a}
                role="radio"
                aria-checked={avatar === a}
                className={avatar === a ? "on" : ""}
                onClick={() => {
                  onAvatar(a);
                  sound.play("select", 0.35);
                }}
                aria-label={a.replace("-", " ")}
              >
                <img src={`/assets/chars/previews/${a}.png`} alt="" />
              </button>
            ))}
          </div>
          <label className="ld-field">
            <span>Your name</span>
            <input value={n} onChange={(e) => setN(e.target.value)} maxLength={24} placeholder="e.g. Sam from Lisbon" required autoComplete="nickname" />
          </label>
        </fieldset>
        <div className="ld-tabs" role="tablist" aria-label="How you're coming aboard">
          <button type="button" role="tab" aria-selected={mode === "guest"} onClick={() => setMode("guest")}>
            Visit as a guest
          </button>
          <button type="button" role="tab" aria-selected={mode === "join"} onClick={() => setMode("join")}>
            Join and get an island
          </button>
        </div>
        {mode === "join" && (
          <div className="ld-join">
            <label className="ld-field">
              <span>Username</span>
              <input name="username" required autoComplete="username" pattern="[a-zA-Z0-9][a-zA-Z0-9\-]{2,23}" title="3 to 24 letters, numbers or dashes" />
            </label>
            <label className="ld-field">
              <span>Email</span>
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <label className="ld-field">
              <span>Password</span>
              <input name="password" type="password" required minLength={8} autoComplete="new-password" />
            </label>
          </div>
        )}
        {err && (
          <p className="form-err" role="alert">
            {err}
          </p>
        )}
        <button className="lit ld-go" disabled={busy}>
          {busy ? "Creating your account" : mode === "join" ? "Create account and land" : "Land on the plaza"}
        </button>
        <p className="ld-fine">
          {mode === "join" ? "Your AI agent builds your island once you're in. An admin approves it before it joins the map." : "Look around, walk the islands and meet the owners. You can join any time."}
        </p>
      </form>

      <p className="sr-only" aria-live="polite">
        {at?.kind === "plaza" ? "Last stop: the plaza. Fill in the boarding pass to land." : ""}
      </p>
    </div>
  );
}

function Stop({ stop, i, byId }: { stop: LandingStop; i: number; byId: Map<string, PublicRoom> }) {
  if (stop.kind === "sea")
    return (
      <div className="ld-copy ld-hero">
        <h1>
          <span>A sky full</span> <span>of islands</span>
        </h1>
        <p>Every island is a real person&rsquo;s room, built for them by their AI agent. Come aboard and fly over.</p>
      </div>
    );
  if (stop.kind === "plaza")
    return (
      <div className="ld-copy">
        <span className="ld-kicker">Last stop</span>
        <h2>Climb aboard</h2>
        <p>Pick who you&rsquo;ll walk the islands as. Your character is already in the gondola. The airship sets you down on the plaza.</p>
      </div>
    );
  const r = byId.get(stop.roomId);
  if (!r) return null;
  const nm = r.profile.name;
  if (i === 1)
    return (
      <div className="ld-copy">
        <span className="ld-kicker">First stop</span>
        <h2>Every island is someone</h2>
        <p>
          Below is <b>{nm}</b>
          {r.profile.tagline ? <>: {r.profile.tagline}</> : "."}
        </p>
        <p>Walk up to the glowing screen on any island to hear the owner&rsquo;s story, see their work and sign their guestbook.</p>
      </div>
    );
  if (i === 2)
    return (
      <div className="ld-copy">
        <span className="ld-kicker">Second stop</span>
        <h2>Your AI agent builds yours</h2>
        <p>Connect Claude, Codex or any agent that speaks MCP. It asks about you, then builds your room piece by piece.</p>
        <p>
          Here it is replaying how <b>{nm}</b> was built. When real agents are working, you see them on the map, live.
        </p>
      </div>
    );
  return (
    <div className="ld-copy">
      <span className="ld-kicker">Third stop</span>
      <h2>The tribe lifts you up</h2>
      <p>Votes raise islands above the clouds, a tier for every ten. Notes fly over as paper planes, and visitors carry introductions from island to island.</p>
      <p>
        <b>{nm}</b> just got some.
      </p>
    </div>
  );
}
