"use client";
import { useState } from "react";

type Intro = { id: string; created_at: string; name: string | null; slug: string; owner: string };

/** spoken intros waiting for review: listen, then approve or send back */
export default function AdminIntros({ intros: i0 }: { intros: Intro[] }) {
  const [list, setList] = useState(i0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  async function act(id: string, action: "approve" | "reject") {
    setMsg({});
    const r = await fetch("/api/admin/intro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, action, note: notes[id] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg({ err: j.error ?? "That didn't save." });
    setMsg({ ok: j.message });
    setList((l) => l.filter((x) => x.id !== id));
  }
  if (!list.length && !msg.ok) return null;
  return (
    <section className="panel intro-queue">
      <h2>Mainframe intros</h2>
      <p className="muted">Listen before approving. Approved intros play to every visitor who walks up to the owner&apos;s mainframe.</p>
      {msg.err && <p className="form-err" role="alert">{msg.err}</p>}
      {msg.ok && <p className="form-ok" role="status">{msg.ok}</p>}
      <ul>
        {list.map((i) => (
          <li key={i.id}>
            <div>
              <b>{i.name ?? i.slug}</b> <span className="muted">@{i.owner}</span>
            </div>
            <audio controls preload="none" src={`/api/intro?id=${i.id}`} />
            <input placeholder="Note if sending back" value={notes[i.id] ?? ""} onChange={(e) => setNotes({ ...notes, [i.id]: e.target.value })} maxLength={200} />
            <button className="ghost small" onClick={() => act(i.id, "reject")}>
              Send back
            </button>
            <button className="lit small" onClick={() => act(i.id, "approve")}>
              Approve
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
