"use client";
import { useEffect, useState } from "react";
import { sound } from "./world/audio";

/** The Tribe Center jar, a visitor's coin purse, and the bell an owner hears. */

export type JarState = {
  total: number;
  goals: { at: number; unlock: string; label: string; done: boolean }[];
  next: { at: number; unlock: string; label: string } | null;
  unlocked: string[];
  recent: { name: string | null; amount: number }[];
};

type Wallet = {
  balance: number;
  daily: number;
  earned: { reason: string; n: number; total: number }[];
  history: { room_id: string | null; amount: number; note: string | null; created_at: string; thanked_at: string | null }[];
};

const visitor = () => localStorage.getItem("vt_visitor") ?? "";

export function useWallet(open = true) {
  const [w, setW] = useState<Wallet | null>(null);
  const load = () =>
    fetch(`/api/coins?visitor=${encodeURIComponent(visitor())}`)
      .then((r) => r.json())
      .then(setW)
      .catch(() => {});
  useEffect(() => {
    if (open) load();
  }, [open]);
  return { wallet: w, reload: load };
}

export function JarDialog({ jar, onClose, onGiven }: { jar: JarState | null; onClose: () => void; onGiven: () => void }) {
  const { wallet, reload } = useWallet();
  const [amount, setAmount] = useState(5);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const goal = jar?.next?.at ?? jar?.goals.at(-1)?.at ?? 400;
  const pct = jar ? Math.min(100, (jar.total / goal) * 100) : 0;
  async function give() {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/coins", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "give", visitor: visitor(), name: localStorage.getItem("vt_name"), roomId: null, amount }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setMsg({ ok: false, text: j.error ?? "The coins didn't go in. Try again." });
    sound.play("chime", 0.7);
    setMsg({ ok: true, text: `${amount} ${amount === 1 ? "coin" : "coins"} in the jar. Thank you.` });
    reload();
    onGiven();
  }
  return (
    <div className="card-wrap jar-wrap" role="dialog" aria-modal="true" aria-label="Community jar" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="jar-card">
        <button className="close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div className="jar-glass" aria-hidden>
          <span style={{ height: `${pct}%` }} />
        </div>
        <div className="jar-body">
          <h2>The community jar</h2>
          <p>
            Everyone&apos;s spare coins go in here. When it fills to a mark, something new appears over the whole map, for every visitor.
          </p>
          <ol className="jar-goals">
            {(jar?.goals ?? []).map((g) => (
              <li key={g.at} className={g.done ? "done" : ""}>
                <b>{g.at}</b> {g.label}
              </li>
            ))}
          </ol>
          <p className="jar-total">
            {jar ? (jar.next ? `${jar.total} of ${jar.next.at} coins` : `${jar.total} coins. Every goal is reached.`) : "…"}
          </p>
          <div className="give-row" role="radiogroup" aria-label="How many coins">
            {[1, 5, 10, 25].map((n) => (
              <button type="button" key={n} role="radio" aria-checked={amount === n} className={amount === n ? "on" : ""} onClick={() => setAmount(n)} disabled={wallet !== null && n > wallet.balance}>
                {n}
              </button>
            ))}
            <span className="purse">{wallet ? `You have ${wallet.balance}` : "…"}</span>
          </div>
          <button className="lit" onClick={give} disabled={busy || !wallet?.balance}>
            Put {amount} in the jar
          </button>
          {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}
          {jar && jar.recent.length > 0 && (
            <p className="jar-recent">
              Lately: {jar.recent.map((r) => `${r.name ?? "a visitor"} (${r.amount})`).join(", ")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** "+5 coins" floating up from the stamp */
export function CoinsBurst({ amount }: { amount: number }) {
  useEffect(() => sound.play("chime", 0.45), []);
  return (
    <div className="coins-burst" role="status">
      <span aria-hidden className="coin" />+{amount} coins
    </div>
  );
}

/** an owner hears their bell: a visitor is at the door */
export function BellCall({ name, onWave, onClose }: { name: string | null; onWave: () => Promise<boolean>; onClose: () => void }) {
  const [state, setState] = useState<"idle" | "sent" | "gone">("idle");
  useEffect(() => {
    const t = setTimeout(onClose, state === "idle" ? 25000 : 2500);
    return () => clearTimeout(t);
  }, [state, onClose]);
  return (
    <div className="bell-call" role="alertdialog" aria-label="Someone rang your bell">
      <span className="bell-icon" aria-hidden />
      <p>
        <b>{name ?? "A visitor"}</b> rang the bell on your island.
      </p>
      {state === "idle" ? (
        <div>
          <button className="lit small" onClick={async () => setState((await onWave()) ? "sent" : "gone")}>
            Wave back
          </button>
          <button className="ghost small" onClick={onClose}>
            Not now
          </button>
        </div>
      ) : (
        <p>{state === "sent" ? "Waved. They'll see it on the map." : "They've already left."}</p>
      )}
    </div>
  );
}
