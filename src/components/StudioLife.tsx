"use client";
import { useEffect, useRef, useState } from "react";

/** Studio sections for the living map: the mainframe's spoken intro, supporters, and matchmaker bridges. */

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
};

/* ---------- the talking mainframe ---------- */

type Intro = { id: string; status: string; note: string | null; created_at: string };

export function IntroRecorder() {
  const [list, setList] = useState<Intro[] | null>(null);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [clip, setClip] = useState<Blob | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const load = () =>
    fetch("/api/studio/intro")
      .then((r) => r.json())
      .then((j) => setList(j.intros ?? []))
      .catch(() => setList([]));
  useEffect(() => {
    load();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  async function start() {
    setMsg(null);
    setClip(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setClip(new Blob(chunks.current, { type: r.mimeType || "audio/webm" }));
        if (timer.current) clearInterval(timer.current);
        setRec(null);
      };
      r.start();
      setRec(r);
      setSecs(0);
      timer.current = setInterval(() => {
        setSecs((s) => {
          if (s + 1 >= 30) r.state === "recording" && r.stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      setMsg({ ok: false, text: "The browser didn't allow the microphone. Allow it in the address bar, or upload a recording instead." });
    }
  }

  async function send(file: Blob) {
    setBusy(true);
    setMsg(null);
    const form = new FormData();
    const type = (file.type || "audio/webm").split(";")[0];
    form.append("file", new File([file], "intro", { type }));
    const r = await fetch("/api/studio/intro", { method: "POST", body: form }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setMsg({ ok: false, text: j.error ?? "The recording didn't upload. Try again." });
    setClip(null);
    setMsg({ ok: true, text: j.message });
    load();
  }

  const live = list?.find((i) => i.status === "approved");
  return (
    <section className="step done">
      <span className="step-mark">♪</span>
      <div>
        <h2>Give your mainframe a voice</h2>
        <p>
          Record up to 30 seconds introducing yourself. After an admin approves it, your mainframe says it to every visitor who walks up, and your profile gets a play button.
        </p>
        <div className="review-actions">
          {rec ? (
            <button className="lit" onClick={() => rec.stop()}>
              Stop recording ({30 - secs}s left)
            </button>
          ) : (
            <button className="lit" onClick={start} disabled={busy}>
              {clip ? "Record again" : "Record"}
            </button>
          )}
          <label className="ghost upload-btn">
            Upload a file
            <input type="file" accept="audio/*" hidden onChange={(e) => e.target.files?.[0] && send(e.target.files[0])} />
          </label>
        </div>
        {clip && !rec && (
          <div className="review-actions">
            <audio controls src={URL.createObjectURL(clip)} />
            <button className="lit" onClick={() => send(clip)} disabled={busy}>
              Send for review
            </button>
          </div>
        )}
        {msg && (
          <p className={msg.ok ? "muted" : "err"} role="status">
            {msg.text}
          </p>
        )}
        {list && list.length > 0 && (
          <ul className="sq-list compact">
            {list.map((i) => (
              <li key={i.id}>
                Recorded {ago(i.created_at)}:{" "}
                <b>{i.status === "pending" ? "waiting for review" : i.status === "approved" ? "playing on the map" : i.status === "rejected" ? "sent back" : "replaced"}</b>
                {i.note && <span className="muted">. Note: {i.note}</span>}
                {(i.status === "pending" || i.status === "approved") && <audio controls preload="none" src={`/api/intro?id=${i.id}`} />}
              </li>
            ))}
          </ul>
        )}
        {list && !live && list.length === 0 && <p className="muted">No intro yet.</p>}
      </div>
    </section>
  );
}

/* ---------- supporters ---------- */

type Gift = { id: string; name: string | null; amount: number; note: string | null; created_at: string; thanked_at: string | null };

export function Supporters() {
  const [data, setData] = useState<{ total: number; list: Gift[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/studio/supporters")
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ total: 0, list: [] }));
  }, []);
  async function thank(id: string) {
    setBusy(id);
    const r = await fetch("/api/studio/supporters", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    const j = await r.json().catch(() => null);
    setBusy(null);
    if (r.ok && j) setData(j);
  }
  return (
    <section className="step done">
      <span className="step-mark">◎</span>
      <div>
        <h2>Your supporters</h2>
        <p>
          Visitors earn coins by exploring and give them to islands they like. Say thank you and it reaches them on the map.
          {data ? ` ${data.total} ${data.total === 1 ? "coin" : "coins"} so far.` : ""}
        </p>
        {data && data.list.length > 0 ? (
          <ul className="sq-list compact">
            {data.list.map((g) => (
              <li key={g.id}>
                <b>{g.name ?? "A visitor"}</b> gave {g.amount} {g.amount === 1 ? "coin" : "coins"}, {ago(g.created_at)}
                {g.note && <>, with a note: “{g.note}”</>}
                {g.thanked_at ? (
                  <span className="muted">, thanked</span>
                ) : (
                  <button className="link-btn" onClick={() => thank(g.id)} disabled={busy === g.id}>
                    Say thanks
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          data && <p className="muted">No coins yet. They show up here as visitors give them.</p>
        )}
      </div>
    </section>
  );
}

/* ---------- matchmaker bridges ---------- */

type Match = { a: string; b: string; reason: string; confirmed: boolean; aOk: boolean; bOk: boolean };
type RoomLite = { id: string; slug: string; name: string };

export function Matches() {
  const [data, setData] = useState<{ roomId: string | null; list: Match[] } | null>(null);
  const [names, setNames] = useState<Map<string, RoomLite>>(new Map());
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/studio/bridges")
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ roomId: null, list: [] }));
    fetch("/api/rooms/names")
      .then((r) => r.json())
      .then((j) => setNames(new Map((j.rooms ?? []).map((r: RoomLite) => [r.id, r]))))
      .catch(() => {});
  }, []);
  async function say(other: string, yes: boolean) {
    setMsg(null);
    const r = await fetch("/api/studio/bridges", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ other, yes }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.error ?? "That didn't save. Try again.");
    setData({ roomId: j.roomId, list: j.list });
    setMsg(j.confirmed ? "Bridge built. It glows on the map between your islands." : yes ? "Saved. The bridge goes up when they say yes too." : "Okay, no bridge.");
  }
  if (!data?.roomId) return null;
  return (
    <section className="step done">
      <span className="step-mark">⌒</span>
      <div>
        <h2>Neighbours you could help</h2>
        <p>The map spots islands that have something in common with yours. Say yes to one, and when its owner says yes too, a glowing bridge joins your islands for every visitor to see.</p>
        {msg && (
          <p className="muted" role="status">
            {msg}
          </p>
        )}
        {data.list.length ? (
          <ul className="sq-list compact">
            {data.list.map((m) => {
              const other = m.a === data.roomId ? m.b : m.a;
              const mine = m.a === data.roomId ? m.aOk : m.bOk;
              const theirs = m.a === data.roomId ? m.bOk : m.aOk;
              const o = names.get(other);
              return (
                <li key={other}>
                  {o ? <a href={`/p/${o.slug}`}>{o.name}</a> : <b>Another island</b>}: you {m.reason}.{" "}
                  {m.confirmed ? (
                    <span className="muted">Bridge built.</span>
                  ) : (
                    <span className="muted">{mine ? "You said yes." : theirs ? "They already said yes." : ""}</span>
                  )}
                  {mine ? (
                    <button className="link-btn" onClick={() => say(other, false)}>
                      Take back
                    </button>
                  ) : (
                    <button className="link-btn" onClick={() => say(other, true)}>
                      Build the bridge
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">No matches yet. They appear as more islands join.</p>
        )}
      </div>
    </section>
  );
}
