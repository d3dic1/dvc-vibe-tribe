"use client";
import { useEffect, useState } from "react";

/**
 * The owner's social side in the studio: their mood, a night-market offer, meetups, a poll,
 * the order of their featured work, collaborators and their crew.
 */

type Meetup = { id: string; title: string; at: string; minutes: number; going: number; names: string[] };
type Poll = { id: string; question: string; options: string[]; counts: number[]; total: number; closed: boolean };
type Crew = { id: string; name: string; color: string; code: string; members: { roomId: string; name: string | null }[]; notes: { id: string; author: string; text: string; created_at: string }[] };
type Data = {
  stall: { offer: string; url: string | null; until: string } | null;
  mood: "focus" | "open" | "away" | null;
  followers?: number;
  meetups?: Meetup[];
  poll?: Poll | null;
  collaborators: { owner: boolean; ownerName?: string | null; list: { id: string; name: string }[] };
  crew: { roomId: string; crew: Crew | null } | null;
  featured: string[];
};

const MOODS = [
  ["open", "Open to chat", "A small sun shines over your island"],
  ["focus", "Heads down", "A purple cloud: visitors know you're building"],
  ["away", "Away", "A moon: you'll answer later"],
] as const;

async function act(body: Record<string, unknown>) {
  const r = await fetch("/api/studio/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : { error: "You're offline." };
  return { ok: Boolean(r?.ok), ...j };
}
const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function StudioSocial({ onMap, viewerId }: { onMap: boolean; viewerId: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; where: string } | null>(null);
  const load = () =>
    fetch("/api/studio/social")
      .then((r) => r.json())
      .then((j) => !j.error && setD(j))
      .catch(() => {});
  useEffect(() => {
    load();
  }, []);
  async function run(where: string, body: Record<string, unknown>, ok?: string) {
    setMsg(null);
    const j = await act(body);
    if (!j.ok) return setMsg({ ok: false, text: j.error ?? "That didn't save. Try again.", where }), false;
    setMsg({ ok: true, text: ok ?? j.message ?? "Saved.", where });
    await load();
    return j;
  }
  const note = (where: string) =>
    msg?.where === where ? (
      <p className={msg.ok ? "muted" : "err"} role="status">
        {msg.text}
      </p>
    ) : null;
  if (!d) return null;
  return (
    <>
      {onMap && <MapSide d={d} run={run} note={note} />}
      <Featured titles={d.featured} run={run} note={note} />
      <Collaborators d={d} run={run} note={note} viewerId={viewerId} />
      {onMap && <CrewBox crew={d.crew?.crew ?? null} run={run} note={note} />}
    </>
  );
}

type Run = (where: string, body: Record<string, unknown>, ok?: string) => Promise<false | Record<string, unknown>>;
type Note = (where: string) => React.ReactNode;

function MapSide({ d, run, note }: { d: Data; run: Run; note: Note }) {
  const [offer, setOffer] = useState(d.stall?.offer ?? "");
  const [url, setUrl] = useState(d.stall?.url ?? "");
  const [days, setDays] = useState(3);
  const [title, setTitle] = useState("");
  const [at, setAt] = useState("");
  const [minutes, setMinutes] = useState(45);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  return (
    <section className="step done">
      <span className="step-mark">☼</span>
      <div>
        <h2>Bring people to your island</h2>
        <p>
          {d.followers ?? 0} {d.followers === 1 ? "visitor follows" : "visitors follow"} your island. They get a paper plane when you launch, rebuild or schedule a meetup.
        </p>

        <h3 className="sub">Your mood</h3>
        <p className="muted">Shows in the sky over your island for 12 hours.</p>
        <div className="review-actions">
          {MOODS.map(([id, label, hint]) => (
            <button key={id} className={d.mood === id ? "lit" : "ghost"} aria-pressed={d.mood === id} title={hint} onClick={() => run("mood", { action: "mood", mood: id }, `Your mood is “${label}”.`)}>
              {label}
            </button>
          ))}
          {d.mood && (
            <button className="link-btn" onClick={() => run("mood", { action: "mood", mood: null }, "Mood cleared.")}>
              Clear
            </button>
          )}
        </div>
        {note("mood")}

        <h3 className="sub">Night market</h3>
        <p className="muted">A stall opens on your island after dusk with one offer, like a discount or a free trial.</p>
        <form
          className="mini-form"
          onSubmit={(e) => {
            e.preventDefault();
            run("stall", { action: "stall", offer, url, days }, "Your stall opens tonight.");
          }}
        >
          <input value={offer} onChange={(e) => setOffer(e.target.value)} placeholder="e.g. 20% off the first month" maxLength={60} required aria-label="Offer" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link (optional), https://" aria-label="Offer link" type="url" />
          <label>
            for{" "}
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="How many nights">
              {[1, 3, 7, 14].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "night" : "nights"}
                </option>
              ))}
            </select>
          </label>
          <button className="lit small">{d.stall ? "Update the stall" : "Open the stall"}</button>
          {d.stall && (
            <button type="button" className="link-btn" onClick={() => run("stall", { action: "stall", clear: true }, "Stall closed.").then(() => setOffer(""))}>
              Close it
            </button>
          )}
        </form>
        {d.stall && <p className="muted">Open until {fmt(d.stall.until)}.</p>}
        {note("stall")}

        <h3 className="sub">Meetups</h3>
        <p className="muted">Visitors RSVP from your profile. When it starts, a flag flies on your island and island chat opens for everyone standing there.</p>
        {d.meetups && d.meetups.length > 0 && (
          <ul className="sq-list compact">
            {d.meetups.map((m) => (
              <li key={m.id}>
                <b>{m.title}</b>, {fmt(m.at)} ({m.minutes} min). {m.going} going{m.names.length ? `: ${m.names.join(", ")}` : ""}.
                <button className="link-btn" onClick={() => run("meetup", { action: "cancel-meetup", id: m.id }, "Meetup cancelled.")}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="mini-form"
          onSubmit={(e) => {
            e.preventDefault();
            run("meetup", { action: "meetup", title, at: new Date(at).toISOString(), minutes }).then((ok) => ok && (setTitle(""), setAt("")));
          }}
        >
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Demo night: ask me anything" maxLength={80} minLength={4} required aria-label="Meetup title" />
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} required aria-label="Starts at" />
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="Length">
            {[15, 30, 45, 60, 90, 120].map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
          </select>
          <button className="lit small">Schedule</button>
        </form>
        {note("meetup")}

        <h3 className="sub">Ask visitors</h3>
        {d.poll && (
          <div className="poll-own">
            <p>
              <b>{d.poll.question}</b> {d.poll.closed ? "(closed)" : ""}
            </p>
            <ul className="sq-list compact">
              {d.poll.options.map((o, i) => (
                <li key={o}>
                  {o}: {d.poll!.counts[i]} {d.poll!.counts[i] === 1 ? "vote" : "votes"}
                </li>
              ))}
            </ul>
            {!d.poll.closed && (
              <button className="link-btn" onClick={() => run("poll", { action: "close-poll" }, "Poll closed. Results stay on your profile for a week.")}>
                Close the poll
              </button>
            )}
          </div>
        )}
        <form
          className="mini-form col"
          onSubmit={(e) => {
            e.preventDefault();
            run("poll", { action: "poll", question, options: options.filter((o) => o.trim()) }).then((ok) => ok && (setQuestion(""), setOptions(["", ""])));
          }}
        >
          <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. Which feature should I build next?" maxLength={100} minLength={6} required aria-label="Question" />
          {options.map((o, i) => (
            <input key={i} value={o} onChange={(e) => setOptions((os) => os.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Answer ${i + 1}`} maxLength={40} required={i < 2} aria-label={`Answer ${i + 1}`} />
          ))}
          <div className="review-actions">
            {options.length < 4 && (
              <button type="button" className="link-btn" onClick={() => setOptions((os) => [...os, ""])}>
                Add an answer
              </button>
            )}
            <button className="lit small">{d.poll && !d.poll.closed ? "Replace the poll" : "Put up the poll"}</button>
          </div>
        </form>
        {note("poll")}
      </div>
    </section>
  );
}

function Featured({ titles, run, note }: { titles: string[]; run: Run; note: Note }) {
  const [order, setOrder] = useState(titles);
  useEffect(() => setOrder(titles), [titles]);
  if (titles.length < 2) return null;
  const move = (i: number, by: number) =>
    setOrder((o) => {
      const n = [...o];
      const [x] = n.splice(i, 1);
      n.splice(i + by, 0, x);
      return n;
    });
  const changed = order.join("\n") !== titles.join("\n");
  return (
    <section className="step done">
      <span className="step-mark">↕</span>
      <div>
        <h2>Order your featured work</h2>
        <p>Put your best work first. The profile and the trading cards follow this order.</p>
        <ol className="order-list">
          {order.map((t, i) => (
            <li key={t}>
              <span>{t}</span>
              <button className="ghost small" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${t} up`}>
                ↑
              </button>
              <button className="ghost small" onClick={() => move(i, 1)} disabled={i === order.length - 1} aria-label={`Move ${t} down`}>
                ↓
              </button>
            </li>
          ))}
        </ol>
        <button className="lit small" disabled={!changed} onClick={() => run("featured", { action: "featured-order", titles: order }, "Saved. Your profile shows them in this order.")}>
          Save the order
        </button>
        {note("featured")}
      </div>
    </section>
  );
}

function Collaborators({ d, run, note, viewerId }: { d: Data; run: Run; note: Note; viewerId: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const c = d.collaborators;
  if (!c.owner && !c.list.some((x) => x.id === viewerId)) {
    if (!c.ownerName) return null;
  }
  return (
    <section className="step done">
      <span className="step-mark">⚇</span>
      <div>
        <h2>{c.owner ? "Build with a collaborator" : `You help run ${c.ownerName ?? "this"}'s island`}</h2>
        {c.owner ? (
          <>
            <p>Invite up to three people to work on your room with you. They can build drafts with their own agent and send them for review. Only you can invite or remove them.</p>
            {c.list.length > 0 && (
              <ul className="sq-list compact">
                {c.list.map((x) => (
                  <li key={x.id}>
                    {x.name}
                    <button className="link-btn" onClick={() => run("collab", { action: "remove-collaborator", id: x.id }, `${x.name} can't edit your room any more.`)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {c.list.length < 3 && (
              <div className="review-actions">
                <button
                  className="lit small"
                  onClick={async () => {
                    const j = await run("collab", { action: "invite" }, "Invite link ready. It works once, for 7 days.");
                    if (j && typeof j.token === "string") setLink(`${location.origin}/invite/${j.token}`);
                  }}
                >
                  Make an invite link
                </button>
              </div>
            )}
            {link && (
              <p className="invite-link">
                <code>{link}</code>{" "}
                <button
                  className="link-btn"
                  onClick={() =>
                    navigator.clipboard.writeText(link).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    })
                  }
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </p>
            )}
          </>
        ) : (
          <>
            <p>You can build drafts and send them for review, like the owner. Everyone working on it: {[c.ownerName, ...c.list.map((x) => x.name)].filter(Boolean).join(", ")}.</p>
            <button className="link-btn" onClick={() => run("collab", { action: "remove-collaborator", id: viewerId }, "You've left the island.").then(() => location.reload())}>
              Leave this island
            </button>
          </>
        )}
        {note("collab")}
      </div>
    </section>
  );
}

function CrewBox({ crew, run, note }: { crew: Crew | null; run: Run; note: Note }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  return (
    <section className="step done">
      <span className="step-mark" style={crew ? { background: crew.color } : undefined}>
        ✦
      </span>
      <div>
        <h2>{crew ? `Your crew: ${crew.name}` : "Start a crew"}</h2>
        {crew ? (
          <>
            <p>
              A coloured line joins your crew&apos;s islands on the map. Share the code <b className="crew-code">{crew.code}</b> with up to {8 - crew.members.length} more owners to bring them in.
            </p>
            <p className="muted">Islands: {crew.members.map((m) => m.name ?? "an island").join(", ")}.</p>
            <h3 className="sub">Notice board</h3>
            <p className="muted">Only crew members see this.</p>
            <form
              className="mini-form"
              onSubmit={(e) => {
                e.preventDefault();
                run("crew", { action: "crew-note", text }, "Pinned to the board.").then((ok) => ok && setText(""));
              }}
            >
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Launching Friday, would love a boost" maxLength={300} required aria-label="Note for your crew" />
              <button className="lit small">Pin it</button>
            </form>
            {crew.notes.length > 0 ? (
              <ul className="sq-list compact">
                {crew.notes.map((n) => (
                  <li key={n.id}>
                    <b>{n.author}</b>: {n.text} <span className="muted">{fmt(n.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Nothing pinned yet.</p>
            )}
            <button className="link-btn" onClick={() => run("crew", { action: "crew-leave" }, "You left the crew.")}>
              Leave the crew
            </button>
          </>
        ) : (
          <>
            <p>A private group of islands: friends, a cohort, a studio. Your islands get joined by a coloured line on the map and you share a notice board.</p>
            <form
              className="mini-form"
              onSubmit={(e) => {
                e.preventDefault();
                run("crew", { action: "crew-create", name }, "Crew started. Share its code to bring others in.");
              }}
            >
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Crew name" maxLength={30} minLength={3} required aria-label="Crew name" />
              <button className="lit small">Start a crew</button>
            </form>
            <form
              className="mini-form"
              onSubmit={(e) => {
                e.preventDefault();
                run("crew", { action: "crew-join", code }, "You joined the crew.");
              }}
            >
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Or join with a code" maxLength={12} required aria-label="Crew code" />
              <button className="ghost small">Join</button>
            </form>
          </>
        )}
        {note("crew")}
      </div>
    </section>
  );
}
