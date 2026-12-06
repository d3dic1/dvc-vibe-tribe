"use client";

import { useEffect, useMemo, useState } from "react";
import type { PublicRoom } from "@/lib/rooms";
import { Card, VARIANT_INFO, factsOf, loadCards, refreshCards, visitor, type CardEntry, type ServerCard } from "./TradingCard";
import { sound } from "./world/audio";
import { FriendBar, type Friend } from "./SocialLife";

/**
 * Trading cards between visitors. Tap someone on the map to see their tribe (the five cards they
 * pinned), ask for one of those in return for one of yours, or just give them a card. They get the
 * offer straight away and answer it; the cards change hands with their serials, signatures and art.
 */

export type TradeView = { id: string; from: string | null; give: ServerCard | null; want: ServerCard | null; at: string; status: string };
type Tribe = { id: string; name: string | null; avatar: string; cards: number; tribe: ServerCard[] };

const label = (rooms: Map<string, PublicRoom>, c: { roomId: string; variant: CardEntry["variant"] }) =>
  `${rooms.get(c.roomId)?.profile.name ?? "an island"} ${VARIANT_INFO[c.variant].name.toLowerCase()} card`;

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/trades", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: visitor(), ...body }) }).catch(() => null);
  if (!res) return { error: "You're offline. Try again in a moment." };
  const j = await res.json().catch(() => ({}));
  return res.ok ? j : { error: j.error ?? "That didn't work. Try again." };
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
}

/** another visitor's tribe, and the offer you make them */
export function VisitorTribe({
  who,
  rooms,
  myName,
  onClose,
  friend,
  onFriends,
}: {
  who: string;
  rooms: PublicRoom[];
  myName: string | null;
  onClose: () => void;
  friend?: Friend;
  onFriends?: () => void;
}) {
  const byRoom = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const [t, setT] = useState<Tribe | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [want, setWant] = useState<number | null>(null);
  const [give, setGive] = useState<number | null>(null);
  const [mine, setMine] = useState<CardEntry[]>([]);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEscape(onClose);
  useEffect(() => {
    fetch(`/api/tribe?who=${encodeURIComponent(who)}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setT(j);
      })
      .catch((e) => setErr(e.message || "That visitor has left the map."));
    setMine(Object.values(loadCards()).filter((c) => c.facts?.id && byRoom.has(c.roomId)));
    refreshCards().then((s) => setMine(Object.values(s).filter((c) => c.facts?.id && byRoom.has(c.roomId))));
  }, [who, byRoom]);

  const wanted = t?.tribe.find((c) => c.id === want) ?? null;
  // you can't offer the same kind of card you're asking for
  const offerable = mine.filter((c) => !wanted || c.roomId !== wanted.roomId || c.variant !== wanted.variant);
  const given = mine.find((c) => c.facts?.id === give) ?? null;
  const first = t?.name?.split(" ")[0] ?? "this visitor";

  async function send() {
    if (!give) return;
    setBusy(true);
    setErr(null);
    const j = await post({ action: "offer", name: myName, to: who, give, want });
    setBusy(false);
    if (j.error) return setErr(j.error);
    sound.play("confirm", 0.6);
    setSent(wanted ? `Offer sent. ${t?.name ?? "They"} can swap their ${label(byRoom, wanted)} for your ${label(byRoom, given!)} any time in the next day.` : `Gift sent. ${t?.name ?? "They"} will see your ${label(byRoom, given!)} and can take it.`);
  }

  return (
    <div className="card-wrap trade-wrap" role="dialog" aria-modal="true" aria-label={`${t?.name ?? "Visitor"}'s tribe`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="trade-sheet">
        <header className="trade-head">
          {t && <img src={`/assets/chars/previews/${t.avatar}.png`} alt="" />}
          <div>
            <h2>{t ? `${t.name ?? "A visitor"}'s tribe` : "Loading their tribe"}</h2>
            {t && (
              <p className="muted">
                {t.cards} {t.cards === 1 ? "card" : "cards"} collected
              </p>
            )}
          </div>
          <button className="ghost small" onClick={onClose}>
            Close
          </button>
        </header>
        {t && onFriends && <FriendBar who={who} name={t.name} friend={friend} onChange={onFriends} />}

        {t && (
          <>
            {t.tribe.length ? (
              <>
                <p className="trade-step">Ask {first} for one of these, or skip it to give a card as a gift.</p>
                <div className="trade-row" role="radiogroup" aria-label={`${first}'s tribe`}>
                  {t.tribe.map((c) => {
                    const r = byRoom.get(c.roomId);
                    if (!r) return null;
                    return (
                      <button
                        key={c.id}
                        role="radio"
                        aria-checked={want === c.id}
                        className={`pp-card trade-pick${want === c.id ? " on" : ""}`}
                        onClick={() => {
                          setWant(want === c.id ? null : c.id);
                          setSent(null);
                        }}
                        aria-label={label(byRoom, c)}
                      >
                        <Card room={r} rooms={rooms} art={c.art} variant={c.variant} facts={factsOf(c)} small />
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="trade-step">{first} hasn&apos;t pinned a tribe yet. You can still give them a card.</p>
            )}

            <p className="trade-step">{wanted ? `Pick one of yours to offer for the ${label(byRoom, wanted)}.` : "Pick one of your cards to give."}</p>
            {offerable.length ? (
              <div className="trade-row trade-mine" role="radiogroup" aria-label="Your cards">
                {offerable.map((c) => {
                  const r = byRoom.get(c.roomId)!;
                  return (
                    <button
                      key={c.facts!.id}
                      role="radio"
                      aria-checked={give === c.facts!.id}
                      className={`pp-card trade-pick${give === c.facts!.id ? " on" : ""}`}
                      onClick={() => {
                        setGive(c.facts!.id!);
                        setSent(null);
                      }}
                      aria-label={label(byRoom, c)}
                    >
                      <Card room={r} rooms={rooms} art={c.art || null} variant={c.variant} facts={c.facts} small />
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="muted">You have no cards to trade yet. Open an island&apos;s profile and collect its card.</p>
            )}
          </>
        )}

        {err && (
          <p className="trade-err" role="alert">
            {err}
          </p>
        )}
        {sent && (
          <p className="trade-ok" role="status">
            {sent}
          </p>
        )}
        {t && !sent && (
          <div className="picker-actions">
            <button className="lit" disabled={!give || busy} onClick={send}>
              {wanted ? "Offer the trade" : "Give the card"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** an offer someone made you, to take or turn down */
export function TradeOffer({ offer, rooms, onDone }: { offer: TradeView; rooms: PublicRoom[]; onDone: (accepted: boolean, msg: string) => void }) {
  const byRoom = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const who = offer.from ?? "A visitor";
  useEscape(() => onDone(false, ""));
  const g = offer.give && byRoom.get(offer.give.roomId);
  const w = offer.want && byRoom.get(offer.want.roomId);
  if (!offer.give || !g) return null;

  async function answer(accept: boolean) {
    setBusy(true);
    const j = await post({ action: accept ? "accept" : "decline", id: offer.id });
    setBusy(false);
    if (j.error) return setErr(j.error);
    if (accept) {
      await refreshCards();
      sound.play("chime", 0.7);
    } else sound.play("close", 0.5);
    onDone(accept, accept ? `The ${label(byRoom, offer.give!)} is in your passport.` : "");
  }

  return (
    <div className="card-wrap trade-wrap" role="dialog" aria-modal="true" aria-label={`Trade offer from ${who}`}>
      <div className="trade-sheet">
        <header className="trade-head">
          <div>
            <h2>{offer.want ? `${who} wants to trade` : `${who} sent you a card`}</h2>
            <p className="muted">{offer.want ? "Their card for one in your tribe. Cards keep their number, edition and signature." : "It's yours if you take it. Cards keep their number, edition and signature."}</p>
          </div>
        </header>
        <div className="trade-swap">
          <figure>
            <div className="pp-card">
              <Card room={g} rooms={rooms} art={offer.give.art} variant={offer.give.variant} facts={factsOf(offer.give)} small />
            </div>
            <figcaption>You get</figcaption>
          </figure>
          {offer.want && w && (
            <>
              <span className="trade-arrows" aria-hidden>
                ⇄
              </span>
              <figure>
                <div className="pp-card">
                  <Card room={w} rooms={rooms} art={offer.want.art} variant={offer.want.variant} facts={factsOf(offer.want)} small />
                </div>
                <figcaption>They get</figcaption>
              </figure>
            </>
          )}
        </div>
        {err && (
          <p className="trade-err" role="alert">
            {err}
          </p>
        )}
        <div className="picker-actions">
          <button className="ghost" disabled={busy} onClick={() => (err ? onDone(false, "") : answer(false))}>
            {err ? "Close" : offer.want ? "No thanks" : "Turn it down"}
          </button>
          {!err && (
            <button className="lit" disabled={busy} onClick={() => answer(true)}>
              {offer.want ? "Trade" : "Take the card"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
