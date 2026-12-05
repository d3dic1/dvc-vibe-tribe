"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRoom } from "@/lib/rooms";
import { matchNeed } from "@/lib/match";

type Props = {
  rooms: PublicRoom[];
  onClose: () => void;
  onPick: (id: string) => void;
  onTour: () => void;
  /** send the lantern bird to the best matches for a need, best first */
  onLantern: (need: string, ids: string[]) => void;
};

export function SearchPalette({ rooms, onClose, onPick, onTour, onLantern }: Props) {
  const [qText, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [country, setCountry] = useState<string | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    setSaved(JSON.parse(localStorage.getItem("vt_saved") ?? "[]"));
  }, []);

  const countries = useMemo(() => [...new Set(rooms.map((r) => r.profile.country).filter(Boolean) as string[])].sort(), [rooms]);

  const results = useMemo(() => {
    const t = qText.trim().toLowerCase();
    return rooms
      .filter((r) => !country || r.profile.country === country)
      .map((r) => {
        const p = r.profile;
        const hay = [p.name, p.tagline, p.category, p.owner, p.country, p.location, ...(p.skills ?? [])].filter(Boolean).join(" ").toLowerCase();
        const score = !t ? 1 : p.name.toLowerCase().startsWith(t) ? 3 : hay.includes(t) ? 1 : 0;
        return { r, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.r.profile.name.localeCompare(b.r.profile.name))
      .map((x) => x.r);
  }, [rooms, qText, country]);

  // a need in plain words ("someone to fix my website") finds islands even when no name matches
  const needs = useMemo(() => (qText.trim().length >= 3 ? matchNeed(rooms, qText) : []), [rooms, qText]);
  const sendBird = () => needs.length && onLantern(qText.trim(), needs.map((m) => m.room.id));

  const savedRooms = rooms.filter((r) => saved.includes(r.slug));

  function surprise() {
    const r = rooms[Math.floor(Math.random() * rooms.length)];
    if (r) onPick(r.id);
  }

  return (
    <div className="palette-wrap" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Find a room">
        <input
          ref={input}
          value={qText}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(results.length - 1, s + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(0, s - 1));
            } else if (e.key === "Enter" && e.shiftKey) sendBird();
            else if (e.key === "Enter" && results[sel]) onPick(results[sel].id);
          }}
          placeholder="Search a name, or say what you need"
          aria-label="Search rooms"
        />
        {needs.length > 0 && (
          <button className="lantern-send" onClick={sendBird}>
            <span className="lantern-icon" aria-hidden />
            <span>
              <b>Send the lantern bird</b>
              <span>
                It flies to the {needs.length === 1 ? "island" : `${needs.length} islands`} that best fit “{qText.trim()}”. Shift + Enter
              </span>
            </span>
          </button>
        )}
        <div className="palette-filters">
          <button onClick={surprise}>Jump to a random room</button>
          <button onClick={onTour}>Take the tour</button>
          {countries.map((c) => (
            <button key={c} aria-pressed={country === c} onClick={() => setCountry(country === c ? null : c)}>
              {c}
            </button>
          ))}
        </div>
        {savedRooms.length > 0 && !qText && (
          <div className="palette-group">
            <h3>Saved</h3>
            <ul>
              {savedRooms.map((r) => (
                <li key={r.id}>
                  <button onClick={() => onPick(r.id)}>
                    <b>{r.profile.name}</b>
                    <span>{r.profile.tagline}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="palette-group">
          <h3>{qText ? `${results.length} ${results.length === 1 ? "room" : "rooms"}` : "Every room"}</h3>
          {results.length === 0 ? (
            <p className="empty">
              {needs.length
                ? "No name matches that, but the lantern bird above knows where to look."
                : `No room matches “${qText}”. Try a skill such as “WordPress” or “fitness”.`}
            </p>
          ) : (
            <ul>
              {results.map((r, i) => (
                <li key={r.id}>
                  <button className={i === sel ? "sel" : ""} onMouseEnter={() => setSel(i)} onClick={() => onPick(r.id)}>
                    <i style={{ background: r.spec?.accent ?? "#F4B860" }} aria-hidden />
                    <b>{r.profile.name}</b>
                    <span>{r.profile.category}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
