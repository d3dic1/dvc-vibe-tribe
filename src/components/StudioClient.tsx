"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { VersionView } from "@/lib/rooms";
import { RoomGraphic } from "./RoomGraphic";
import { SketchDefs } from "./Sketch";

type Conn = { kind: "api" | "mcp"; agent: string | null; first_seen: string; last_seen: string };
type Room = { id: string; slug: string; gx: number | null; gy: number | null; approved_version_id: string | null } | null;
type Props = {
  user: { username: string; isMember: boolean; paid: boolean };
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

  const [launch, setLaunch] = useState({ text: "", url: "" });
  async function postLaunch(e: React.FormEvent) {
    e.preventDefault();
    const j = await post("/api/studio/update", launch, "launch");
    if (j) {
      setMsg({ ok: j.message });
      setLaunch({ text: "", url: "" });
    }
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
                  <svg viewBox="-140 -90 280 240" aria-hidden>
                    <SketchDefs />
                    <RoomGraphic spec={v.spec} imageUrl={v.hasImage ? `/api/rooms/image/${v.id}` : null} seed={v.id} accent={v.spec?.accent} />
                  </svg>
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
            <p>Post a launch update. A beam of light rises over your room on the map for 48 hours, and it appears in the Lit tonight strip.</p>
            <form onSubmit={postLaunch} className="review-actions">
              <input value={launch.text} onChange={(e) => setLaunch({ ...launch, text: e.target.value })} placeholder="What did you launch?" maxLength={140} required />
              <input value={launch.url} onChange={(e) => setLaunch({ ...launch, url: e.target.value })} placeholder="Link (optional)" style={{ flex: "0 1 220px" }} />
              <button className="lit" disabled={busy === "launch"}>
                Post launch
              </button>
            </form>
          </div>
        </section>
      )}
    </>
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
