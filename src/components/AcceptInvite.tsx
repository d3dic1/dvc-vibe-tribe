"use client";
import { useState } from "react";

export function AcceptInvite({ token }: { token: string }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function accept() {
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/studio/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "accept-invite", token }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : { error: "You're offline. Try again." };
    setBusy(false);
    if (!r?.ok) return setErr(j.error ?? "That didn't work. Try again.");
    window.location.href = "/studio";
  }
  return (
    <>
      <button className="lit" onClick={accept} disabled={busy}>
        Join as a collaborator
      </button>
      {err && <p className="err">{err}</p>}
    </>
  );
}
