"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { VersionView } from "@/lib/rooms";
import { IntroRecorder, Matches, Supporters } from "./StudioLife";
import { StudioSocial } from "./StudioSocial";

type Conn = { kind: "api" | "mcp"; agent: string | null; first_seen: string; last_seen: string };
type Room = { id: string; slug: string; gx: number | null; gy: number | null; approved_version_id: string | null } | null;
type Props = {
  user: { id: string; username: string; isMember: boolean; paid: boolean };
  initial: { connections: Conn[]; room: Room; versions: VersionView[]; keys: { kind: string; prefix: string; created_at: string; last_used_at: string | null }[] };
};

const ago = (iso: string) => {
  const s = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
};
const SOURCE: Record<string, string> = { mcp: "MCP agent", api: "API key", png: "Image upload", seed: "Starter map", web: "Web" };

export default function StudioClient({ user: u0, initial }: Props) {
  const [user, setUser] = useState(u0);
  const [conns, setConns] = useState(initial.connections);
  const [room, setRoom] = useState(initial.room);
  const [versions, setVersions] = useState(initial.versions);
  const [secrets, setSecrets] = useState<{ mcp?: string; mcpUrl?: string; api?: string }>({});
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const connected = conns.length > 0;
  const keyFor = (k: string) => initial.keys.find((x) => x.kind === k);

  // Poll so the page notices the moment an agent connects or a draft arrives.
  useEffect(() => {
    if (!user.paid) return;
    const t = setInterval(async () => {
      const r = await fetch("/api/studio/status");
      if (!r.ok) return;
      const j = await r.json();
      setConns(j.connections);
      setRoom(j.room);
      setVersions(j.versions);
    }, 4000);
    return () => clearInterval(t);
  }, [user.paid]);

  async function post(url: string, body: unknown, key: string) {
    setBusy(key);
    setMsg({});
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    setBusy(null);
    if (!r.ok) {
      setMsg({ err: j.error });
      return null;
    }
    return j;
  }

  async function membership(action: "join" | "pay") {
    const j = await post("/api/studio/membership", { action }, action);
    if (j) {
      setUser((u) => (action === "join" ? { ...u, isMember: true } : { ...u, paid: true }));
      setMsg({ ok: j.message });
    }
  }
  async function makeKey(kind: "mcp" | "api") {
    const j = await post("/api/studio/keys", { kind }, kind);
    if (j) setSecrets((s) => (kind === "mcp" ? { ...s, mcp: j.secret, mcpUrl: j.url } : { ...s, api: j.secret }));
  }
  async function submitV(id: string) {
    const j = await post("/api/studio/submit", { versionId: id }, id);
    if (j) {
      setMsg({ ok: j.message });
      setVersions((vs) => vs.map((v) => (v.id === id ? { ...v, status: "submitted" } : v.status === "submitted" ? { ...v, status: "superseded" } : v)));
    }
  }

  const fileRef = useRef<HTMLInputElement>(null);
  async function uploadPng(file: File) {
    setBusy("png");
    setMsg({});
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/api/studio/png", { method: "POST", body: fd });
    const j = await r.json();
    setBusy(null);
    if (!r.ok) return setMsg({ err: j.error });
    setMsg({ ok: "Image received as a private draft. Preview it below, then submit it for review." });
    const s = await (await fetch("/api/studio/status")).json();
    setVersions(s.versions);
    setRoom(s.room);
  }

  const [launch, setLaunch] = useState({ text: "", url: "", at: "" });
  async function postLaunch(e: React.FormEvent) {
    e.preventDefault();
    // a datetime-local value is the owner's own clock: send it as an exact moment
    const at = launch.at ? new Date(launch.at).toISOString() : undefined;
    const j = await post("/api/studio/update", { text: launch.text, url: launch.url, at }, "launch");
    if (j) {
      setMsg({ ok: j.message });
      setLaunch({ text: "", url: "", at: "" });
    }
  }

  // an ask to the tribe: visitors carry it to islands that could help
  type MyQuest = { id: string; ask: string; createdAt: string; deliveries: { to_room_id: string; courier: string; created_at: string; slug: string }[] } | null;
  const [quest, setQuest] = useState<MyQuest>(null);
  const [askText, setAskText] = useState("");
  useEffect(() => {
    fetch("/api/studio/quest")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setQuest(j.quest))
      .catch(() => {});
  }, [room?.gx]);
  async function postAsk(e: React.FormEvent) {
    e.preventDefault();
    const j = await post("/api/studio/quest", { ask: askText }, "ask");
    if (j) {
      setQuest(j.quest);
      setAskText("");
      setMsg({ ok: "Your ask is waiting on your island as a parcel. Visitors who know someone will carry it over." });
    }
  }
  async function closeAsk() {
    const j = await post("/api/studio/quest", { close: true }, "ask");
    if (j) setQuest(j.quest);
  }

  const mcpUrl = secrets.mcpUrl ?? `${origin}/api/mcp/<your-link-token>`;
  const apiKey = secrets.api ?? "vt_api_...";
  const onMap = room?.gx != null;
  const stepState = (done: boolean, available: boolean) => (done ? "done" : available ? "now" : "locked");

  return (
    <>
      <h1>{onMap ? "Your room is on the map" : "Open your room"}</h1>
      <p className="lede">
        {onMap ? (
          <>
            Visitors can find you at{" "}
            <Link href={`/p/${room!.slug}`}>
              {origin.replace(/^https?:\/\//, "")}/p/{room!.slug}
            </Link>
            . Edits go through the same review, and visitors keep seeing your last approved room until then.
          </>
        ) : (
          "Your agent builds the room; an admin approves it before it joins the map. Four steps, signed in as @" + user.username + "."
        )}
      </p>
      {msg.err && <p className="form-err" role="alert">{msg.err}</p>}
      {msg.ok && <p className="form-ok" role="status">{msg.ok}</p>}

      {/* 1 membership */}
      <section className={`step ${stepState(user.paid, true)}`}>
        <span className="step-mark">1</span>
        <div>
          <h2>Membership and listing</h2>
          <p>Members get a room on the map. Listing it is a one-time $10. This is a simulation: no card is asked for and nothing is charged.</p>
          {!user.isMember ? (
            <button className="lit" onClick={() => membership("join")} disabled={busy === "join"}>
              Become a member
            </button>
          ) : !user.paid ? (
            <div className="sim-pay">
              <span className="price">$10</span>
              <span className="muted">One-time room listing. Simulated payment.</span>
              <button className="lit" onClick={() => membership("pay")} disabled={busy === "pay"}>
                Pay $10 (simulated)
              </button>
            </div>
          ) : (
            <span className="status approved">Member, listing paid</span>
          )}
        </div>
      </section>

      {/* 2 connect */}
      <section className={`step ${stepState(connected, user.paid)}`}>
        <span className="step-mark">2</span>
        <div>
          <h2>Connect your agent</h2>
          <p>
            Any MCP agent works: Claude Code, OpenAI Codex or Gemini CLI. Or use a plain API key. The build routes unlock the moment a real connection arrives.{" "}
            {connected ? (
              <span className="status connected">
                Connected: {conns.map((c) => `${c.kind.toUpperCase()}${c.agent ? ` (${c.agent})` : ""}, ${ago(c.last_seen)}`).join("; ")}
              </span>
            ) : (
              user.paid && <span className="status waiting">Waiting for your agent</span>
            )}
          </p>
          {user.paid && (
            <div className="routes" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <div className="route">
                <h3>MCP server</h3>
                <p className="muted">Your personal server URL links your account. Keep it private, like a password.</p>
                {secrets.mcpUrl ? (
                  <>
                    <Copy text={secrets.mcpUrl} />
                    <p className="muted">Claude Code</p>
                    <Copy text={`claude mcp add --transport http vibe-tribe ${secrets.mcpUrl}`} />
                    <p className="muted">Codex (~/.codex/config.toml) or Gemini CLI: add an HTTP MCP server with this URL.</p>
                  </>
                ) : (
                  <>
                    {keyFor("mcp") && <p className="muted">A link starting {keyFor("mcp")!.prefix}… is active. A new one replaces it.</p>}
                    <button className="lit" onClick={() => makeKey("mcp")} disabled={busy === "mcp"}>
                      {keyFor("mcp") ? "Replace my MCP link" : "Create my MCP link"}
                    </button>
                  </>
                )}
              </div>
              <div className="route">
                <h3>API key</h3>
                <p className="muted">Send room data from any agent or script. Shown once.</p>
                {secrets.api ? (
                  <>
                    <Copy text={secrets.api} />
                    <Copy text={`curl -H "Authorization: Bearer ${secrets.api}" ${origin}/api/v1/template`} />
                  </>
                ) : (
                  <>
                    {keyFor("api") && <p className="muted">A key starting {keyFor("api")!.prefix}… is active. A new one replaces it.</p>}
                    <button className="lit" onClick={() => makeKey("api")} disabled={busy === "api"}>
                      {keyFor("api") ? "Replace my API key" : "Create an API key"}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3 build */}
      <section className={`step ${stepState(versions.length > 0, connected)}`}>
        <span className="step-mark">3</span>
        <div>
          <h2>Build the room</h2>
          <p>Pick any route. Each one makes a private draft that only you and the admins can see.</p>
          <div className="routes">
            <div className="route">
              <h3>Ask your MCP agent</h3>
              <p className="grow">Paste this into the agent you connected:</p>
              <Copy text="Use the vibe-tribe tools to build my room. Read the template, interview me for my profile, then save a draft and show me the preview link." />
            </div>
            <div className="route">
              <h3>Send it with the API</h3>
              <p className="grow">POST a room spec and profile as JSON.</p>
              <Copy
                text={`curl -X POST ${origin}/api/v1/room/draft \\\n  -H "Authorization: Bearer ${apiKey}" \\\n  -H "Content-Type: application/json" \\\n  -d @room.json`}
              />
            </div>
            <div className="route">
              <h3>PDF and image</h3>
              <p className="grow">Give the art sheet to your agent, then upload the transparent PNG it makes.</p>
              <a className={`ghost${connected ? "" : " disabled"}`} href={connected ? "/api/brief.pdf" : undefined} aria-disabled={!connected} style={!connected ? { opacity: 0.5, pointerEvents: "none" } : undefined}>
                Download the room brief (PDF)
              </a>
              <a className="ghost small" href="/api/template.png" download>
                Blank template PNG
              </a>
              <label className="drop" style={!connected ? { opacity: 0.5, pointerEvents: "none" } : undefined}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png"
                  disabled={!connected}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadPng(f);
                    e.target.value = "";
                  }}
                />
                {busy === "png" ? "Checking your PNG…" : "Upload transparent PNG"}
                <span className="muted">1024 x 1024, background removed</span>
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* 4 review */}
      <section className={`step ${stepState(onMap, versions.length > 0)}`}>
        <span className="step-mark">4</span>
        <div>
          <h2>Preview and send for review</h2>
          <p>Check the room and profile on desktop and phone. When it looks right, send it to the review queue.</p>
          {versions.length === 0 ? (
            <p className="muted">No drafts yet. They appear here as soon as your agent saves one.</p>
          ) : (
            <ul className="versions">
              {versions.map((v) => (
                <li key={v.id} className="version">
                  <IslandChip floor={v.spec?.floor.tone} accent={v.spec?.accent} image={v.hasImage ? `/api/rooms/image/${v.id}` : null} />
                  <div className="meta">
                    <b>{v.profile.name}</b>
                    <span className="muted">
                      {SOURCE[v.source] ?? v.source}, {ago(v.createdAt)}
                    </span>
                    <span>
                      <span className={`status ${v.status}`}>{v.status === "submitted" ? "In review" : v.status === "superseded" ? "Replaced" : v.status[0].toUpperCase() + v.status.slice(1)}</span>
                    </span>
                    {v.note && <span className="note">Admin note: {v.note}</span>}
                  </div>
                  <div className="btns">
                    <a className="ghost small" href={`/preview/${v.id}`} target="_blank" rel="noopener">
                      Preview
                    </a>
                    {(v.status === "draft" || v.status === "rejected") && (
                      <button className="lit small" onClick={() => submitV(v.id)} disabled={busy === v.id}>
                        Send for review
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {onMap && (
        <section className="step done">
          <span className="step-mark">★</span>
          <div>
            <h2>Light up your room</h2>
            <p>
              Post a launch update. A beam of light rises over your island for 48 hours, and it appears in the Launched this week strip. Pick a time to schedule it instead: your island counts down,
              visitors can ask to be reminded, and fireworks go off at zero.
            </p>
            <form onSubmit={postLaunch} className="review-actions">
              <input value={launch.text} onChange={(e) => setLaunch({ ...launch, text: e.target.value })} placeholder="What did you launch?" maxLength={140} required />
              <input value={launch.url} onChange={(e) => setLaunch({ ...launch, url: e.target.value })} placeholder="Link (optional)" style={{ flex: "0 1 220px" }} />
              <input
                type="datetime-local"
                value={launch.at}
                onChange={(e) => setLaunch({ ...launch, at: e.target.value })}
                aria-label="Schedule for (optional)"
                title="Leave empty to launch now"
                style={{ flex: "0 1 210px" }}
              />
              <button className="lit" disabled={busy === "launch"}>
                {launch.at ? "Schedule launch" : "Post launch"}
              </button>
            </form>
          </div>
        </section>
      )}

      {onMap && (
        <section className="step done">
          <span className="step-mark">✉</span>
          <div>
            <h2>Ask the tribe for an introduction</h2>
            <p>
              Say who you are looking for. A parcel appears over your island, and visitors who know someone can carry it to an island that fits. Each delivery leaves an introduction in your guestbook
              and in theirs.
            </p>
            {quest ? (
              <div className="ask-now">
                <p>
                  <b>Your ask:</b> “{quest.ask}”
                </p>
                {quest.deliveries.length ? (
                  <ul>
                    {quest.deliveries.map((d) => (
                      <li key={d.created_at + d.to_room_id}>
                        {d.courier} carried it to <a href={`/p/${d.slug}`}>{d.slug}</a>, {ago(d.created_at)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No deliveries yet. They show up here and in your guestbook.</p>
                )}
                <button className="ghost small" onClick={closeAsk} disabled={busy === "ask"}>
                  Close this ask
                </button>
              </div>
            ) : null}
            <form onSubmit={postAsk} className="review-actions">
              <input value={askText} onChange={(e) => setAskText(e.target.value)} placeholder={quest ? "Replace it with a new ask" : "For example: a designer who knows Webflow"} maxLength={120} minLength={8} required />
              <button className="lit" disabled={busy === "ask"}>
                {quest ? "Replace ask" : "Post ask"}
              </button>
            </form>
          </div>
        </section>
      )}
      {onMap && <Questions />}
      {onMap && <Collectors />}
      {room && <IntroRecorder />}
      {onMap && <Supporters />}
      {onMap && <Matches />}
      {room && <StudioSocial onMap={Boolean(onMap)} viewerId={user.id} />}
    </>
  );
}

/* ---------- visitors' questions: answer them here, or let your agent answer over MCP ---------- */

type SQ = { id: string; name: string | null; text: string; answer: string | null; answeredBy: "profile" | "owner" | "agent" | null; at: string; hidden: boolean };

function Questions() {
  const [list, setList] = useState<SQ[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/studio/questions")
      .then((r) => r.json())
      .then((j) => setList(j.questions ?? []))
      .catch(() => setList([]));
  }, []);
  async function post(id: string, body: Record<string, unknown>) {
    setBusy(id);
    setErr(null);
    const r = await fetch("/api/studio/questions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return setErr(j.error ?? "That did not save. Try again.");
    setList(j.questions);
    setDraft((d) => ({ ...d, [id]: "" }));
  }
  const waiting = (list ?? []).filter((q) => !q.answer && !q.hidden);
  const answered = (list ?? []).filter((q) => q.answer && !q.hidden).slice(0, 8);
  return (
    <section className="step done">
      <span className="step-mark">?</span>
      <div>
        <h2>Visitors&apos; questions</h2>
        <p>
          Visitors can ask your island anything. When your profile already says it, they get that answer at once, privately. Everything else waits here. Answers you give go on your island&apos;s public
          Q&amp;A board. Your AI agent can answer too, with the <code>list_visitor_questions</code> and <code>answer_visitor_question</code> MCP tools.
        </p>
        {err && <p className="form-err" role="alert">{err}</p>}
        {list === null ? (
          <p className="muted">Loading questions</p>
        ) : waiting.length === 0 ? (
          <p className="muted">Nothing waiting for an answer.</p>
        ) : (
          <ul className="sq-list">
            {waiting.map((q) => (
              <li key={q.id}>
                <p>
                  <b>{q.name ?? "A visitor"}</b> asked {ago(q.at)}: “{q.text}”
                </p>
                <form
                  className="review-actions"
                  onSubmit={(e) => {
                    e.preventDefault();
                    post(q.id, { answer: draft[q.id] ?? "" });
                  }}
                >
                  <input value={draft[q.id] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [q.id]: e.target.value }))} placeholder="Your answer" maxLength={400} required />
                  <button className="lit" disabled={busy === q.id}>
                    Answer
                  </button>
                  <button type="button" className="ghost small" onClick={() => post(q.id, { hide: true })} disabled={busy === q.id}>
                    Hide
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {answered.length > 0 && (
          <details className="sq-done">
            <summary>Answered ({answered.length})</summary>
            <ul>
              {answered.map((q) => (
                <li key={q.id}>
                  “{q.text}” <span className="muted">answered {q.answeredBy === "profile" ? "from your profile, privately" : q.answeredBy === "agent" ? "by your agent" : "by you"}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

/* ---------- the people who collected your card, and signing them ---------- */

type Col = { id: number; name: string | null; variant: string; created_at: string; signed_at: string | null };

function Collectors() {
  const [data, setData] = useState<{ total: number; cards: Col[] } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/studio/cards")
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ total: 0, cards: [] }));
  }, []);
  async function sign(body: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/studio/cards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, note }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(j.error ?? "That did not save. Try again.");
    setData({ total: j.total, cards: j.cards });
    setMsg(j.signed ? `Signed ${j.signed} ${j.signed === 1 ? "card" : "cards"}. Collectors on the map see it arrive.` : "Nothing new to sign.");
  }
  const unsigned = (data?.cards ?? []).filter((c) => !c.signed_at);
  return (
    <section className="step done">
      <span className="step-mark">✎</span>
      <div>
        <h2>Sign your trading cards</h2>
        <p>
          Visitors collect your island as a trading card, numbered in the order they collected it. Sign them and your name appears on each card in gold, with a short note if you like.
          {data ? ` ${data.total} ${data.total === 1 ? "card" : "cards"} collected so far.` : ""}
        </p>
        {msg && <p className="muted" role="status">{msg}</p>}
        {data && data.cards.length > 0 ? (
          <>
            <ul className="sq-list compact">
              {data.cards.slice(0, 12).map((c) => (
                <li key={c.id}>
                  <b>{c.name ?? "A visitor"}</b> collected the {c.variant === "day" ? "daylight" : c.variant} card, {ago(c.created_at)}
                  {c.signed_at ? <span className="muted">, signed</span> : (
                    <button className="link-btn" onClick={() => sign({ ids: [c.id] })} disabled={busy}>
                      Sign
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {unsigned.length > 0 && (
              <form
                className="review-actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  sign({ all: true });
                }}
              >
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="A short note, optional (e.g. Thanks for visiting!)" maxLength={40} />
                <button className="lit" disabled={busy}>
                  Sign all {unsigned.length}
                </button>
              </form>
            )}
          </>
        ) : (
          data && <p className="muted">No cards collected yet. They show up here as visitors collect them.</p>
        )}
      </div>
    </section>
  );
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="copy-row">
      <code className="code">{text}</code>
      <button
        className="ghost small"
        onClick={() => {
          navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/** a small floating-island badge for each draft; the full 3D view is one click away in Preview */
function IslandChip({ floor = "#F4EBDD", accent = "#FFB547", image }: { floor?: string; accent?: string; image: string | null }) {
  return (
    <svg viewBox="0 0 120 96" aria-hidden className="island-chip">
      <path d="M14 40 L60 18 L106 40 L60 62 Z" fill={floor} stroke="#2D2346" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M14 40 L60 62 L106 40 L104 46 L60 68 L16 46 Z" fill="#BFE5A6" stroke="#2D2346" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M16 46 L60 68 L104 46 L80 70 L60 92 L40 70 Z" fill="#C9A7BF" stroke="#2D2346" strokeWidth="2.5" strokeLinejoin="round" />
      {image ? (
        <image href={image} x="22" y="-4" width="76" height="76" preserveAspectRatio="xMidYMid meet" />
      ) : (
        <>
          <path d="M66 22 L84 31 L84 12 L66 3 Z" fill={accent} stroke="#2D2346" strokeWidth="2" strokeLinejoin="round" />
          <rect x="70" y="12" width="9" height="7" fill="#2D2346" transform="skewY(26)" />
        </>
      )}
    </svg>
  );
}
