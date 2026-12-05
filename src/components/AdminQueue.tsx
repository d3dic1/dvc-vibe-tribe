"use client";
import { useState } from "react";

type Item = { id: string; name: string; owner: string; source: string; isNew: boolean; submittedAt: string | null; slug: string };
type Recent = { id: string; status: string; at: string; name: string; slug: string };
const SOURCE: Record<string, string> = { mcp: "MCP agent", api: "API key", png: "Image upload" };

export default function AdminQueue({ queue: q0, recent }: { queue: Item[]; recent: Recent[] }) {
  const [queue, setQueue] = useState(q0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, action: "approve" | "reject") {
    setBusy(id);
    setMsg({});
    const r = await fetch("/api/admin/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ versionId: id, action, note: notes[id] }),
    });
    const j = await r.json();
    setBusy(null);
    if (!r.ok) return setMsg({ err: j.error });
    setMsg({ ok: j.message });
    setQueue((qs) => qs.filter((x) => x.id !== id));
  }

  return (
    <>
      {msg.err && <p className="form-err" role="alert">{msg.err}</p>}
      {msg.ok && <p className="form-ok" role="status">{msg.ok}</p>}
      {queue.length === 0 ? (
        <div className="panel">
          <h2>Nothing waiting</h2>
          <p className="muted" style={{ margin: 0 }}>When a member sends a room for review, it appears here with desktop and phone previews.</p>
        </div>
      ) : (
        queue.map((v) => (
          <article key={v.id} className="queue-item">
            <div>
              <h2>{v.name}</h2>
              <p className="muted" style={{ margin: 0 }}>
                @{v.owner}, {v.isNew ? "new room" : "edit to an approved room"}, built with {SOURCE[v.source] ?? v.source}
              </p>
            </div>
            <div className="devices">
              <div>
                <div className="device" style={{ width: 1280 * 0.46, height: 800 * 0.46 }}>
                  <iframe src={`/preview/${v.id}`} title={`${v.name} desktop preview`} width={1280} height={800} style={{ transform: "scale(0.46)" }} />
                </div>
                <p className="device-label">Desktop</p>
              </div>
              <div>
                <div className="device" style={{ width: 390 * 0.6, height: 800 * 0.46 }}>
                  <iframe src={`/preview/${v.id}`} title={`${v.name} phone preview`} width={390} height={(800 * 0.46) / 0.6} style={{ transform: "scale(0.6)" }} />
                </div>
                <p className="device-label">Phone</p>
              </div>
            </div>
            <div className="review-actions">
              <button className="lit" onClick={() => act(v.id, "approve")} disabled={busy === v.id}>
                Approve and place
              </button>
              <input
                placeholder="Note for the owner, e.g. the sign covers the mainframe"
                value={notes[v.id] ?? ""}
                onChange={(e) => setNotes({ ...notes, [v.id]: e.target.value })}
              />
              <button className="ghost" onClick={() => act(v.id, "reject")} disabled={busy === v.id}>
                Send back
              </button>
              <a className="ghost small" href={`/preview/${v.id}`} target="_blank" rel="noopener">
                Open full preview
              </a>
            </div>
          </article>
        ))
      )}
      {recent.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <h2>Recent decisions</h2>
          <ul className="versions">
            {recent.map((r) => (
              <li key={r.id} className="panel" style={{ display: "flex", gap: 14, alignItems: "center", padding: "12px 18px" }}>
                <b>{r.name}</b>
                <span className={`status ${r.status}`}>{r.status === "approved" ? "Approved" : r.status === "rejected" ? "Sent back" : "Replaced"}</span>
                <span className="muted">{new Date(r.at).toLocaleString()}</span>
                {r.status === "approved" && (
                  <a href={`/p/${r.slug}`} style={{ marginLeft: "auto" }}>
                    View on map
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
