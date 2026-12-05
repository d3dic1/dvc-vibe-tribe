"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fx } from "./world/fx";
import { sound } from "./world/audio";

/**
 * The field guide. Wick, a small lantern bird, flies beside a new visitor and teaches the world one
 * thing at a time: each step ticks itself off when the visitor actually does it, and "Show me" does
 * the first part for them. Along the way Wick also explains things the moment they first happen
 * (nightfall, rain, a whale, the weather over an island), once each.
 */

export type StepId =
  | "walk"
  | "island"
  | "profile"
  | "vote"
  | "note"
  | "emote"
  | "lantern"
  | "courier"
  | "passport"
  | "photo"
  | "firstperson"
  | "sky"
  | "ownroom";

export type GuideStep = { id: StepId; title: string; body: string; show?: string };

export const GUIDE_STEPS: GuideStep[] = [
  { id: "walk", title: "Take a few steps", body: "Walk with WASD or the arrow keys, or click the ground (tap on a phone). Drag to look around and scroll to zoom." },
  {
    id: "island",
    title: "Step onto an island",
    body: "Every island is someone's room, built for them by their AI agent. Walking onto one stamps your passport. Long trips are flown by hot-air balloon.",
    show: "Take me to one",
  },
  {
    id: "profile",
    title: "Meet the owner",
    body: "Walk up to the glowing mainframe and press E, or click it. You get their story, their work, launch updates and a guestbook.",
    show: "Open a profile",
  },
  {
    id: "vote",
    title: "Raise an island",
    body: "Upvote the islands you like from their profile. Every 10 net votes lifts an island one tier higher above the clouds, with lit windows in each tier.",
    show: "Open a profile",
  },
  { id: "note", title: "Send a paper-plane note", body: "Write to any owner. Your note folds into a paper plane and flies to their mailbox, where everyone on the map can see it land.", show: "Write one" },
  { id: "emote", title: "Say hi", body: "Press 1 to 4 to wave, cheer, nod or sit. Other visitors walking the islands right now see it, with a speech bubble.", show: "Pick an emote" },
  {
    id: "lantern",
    title: "Ask the lantern bird",
    body: "Open Find a room and say what you need in plain words, like \"someone to build my website\". A bird of light flies to the three islands that fit best.",
    show: "Open the search",
  },
  {
    id: "courier",
    title: "Carry an introduction",
    body: "A parcel with a gold mark floats over islands whose owners are looking for someone. Pick one up, walk it to an island that fits and hand it over. Both owners get the introduction.",
    show: "Find a parcel",
  },
  { id: "passport", title: "Open your passport", body: "Press P. Every island you step onto leaves its own inked stamp. Can you collect them all?", show: "Open it" },
  { id: "photo", title: "Take a photo", body: "Press C to frame a shot, add a miniature blur, stickers or a postcard frame, then save it.", show: "Open the camera" },
  { id: "firstperson", title: "See through your character's eyes", body: "Press V for first person. WASD to walk, drag to look, V again to step back out.", show: "Try it" },
  {
    id: "sky",
    title: "Change the sky",
    body: "The sky follows your clock, and rain comes when the islands go quiet. In settings you can pick any time of day or weather. After dark, rooms light up and stars join the islands people walk between.",
    show: "Open settings",
  },
  {
    id: "ownroom",
    title: "Get an island of your own",
    body: "Join, connect your AI agent with MCP or an API key, and it builds your room. Once an admin approves it, your island rises out of the clouds while everyone watches.",
    show: "Open your room",
  },
];

/** things worth explaining the first time they happen */
export type TipId = "night" | "rain" | "whale" | "weather" | "hours" | "beacon" | "balloon" | "pickup" | "raise" | "agent" | "done";
const TIPS: Record<TipId, string> = {
  agent: "See the little robot with a hammer? That's someone's AI agent working on their island right now. The tag says what it's doing.",
  night: "Night has fallen. Rooms light up, and the stars above join islands people walk between: the brighter the line, the more it's walked.",
  rain: "Rain means the islands have gone quiet: no votes, notes or launches for a while. A vote brings petals.",
  whale: "That's the cloud whale. It surfaces every few minutes at the edge of the islands. Seeing it is lucky.",
  weather: "See the little sky over this island? It's the real weather where the owner lives, right now.",
  hours: "The board on this island says if the owner is around, in your own time zone.",
  beacon: "A column of light over an island means its owner launched something this week. Check the strip at the bottom.",
  balloon: "Long trips are flown by hot-air balloon. Click any island far away and you sail there.",
  pickup: "Now walk it to an island that could help. Stuck? Ask the lantern bird from the chip at the top.",
  raise: "A new island was just approved. It rises out of the clouds and builds itself, live, for everyone on the map.",
  done: "That's everything. You know these islands as well as I do now. I'll be around if you need me.",
};

type Saved = { done: StepId[]; tips: TipId[]; open: boolean; hidden: boolean; started: boolean };
const KEY = "vt_guide";
const load = (): Saved => {
  try {
    return { done: [], tips: [], open: false, hidden: false, started: false, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { done: [], tips: [], open: false, hidden: false, started: false };
  }
};

export function useFieldGuide(enabled: boolean) {
  const [s, setS] = useState<Saved | null>(null);
  const [tip, setTip] = useState<{ id: TipId; text: string; key: number } | null>(null);
  const [cheer, setCheer] = useState<StepId | null>(null);
  useEffect(() => setS(load()), []);
  const save = useCallback((fn: (x: Saved) => Saved) => {
    setS((x) => {
      if (!x) return x;
      const n = fn(x);
      localStorage.setItem(KEY, JSON.stringify(n));
      return n;
    });
  }, []);
  const sRef = useRef(s);
  sRef.current = s;

  const mark = useCallback(
    (id: StepId) => {
      const x = sRef.current;
      if (!x || x.done.includes(id)) return;
      save((v) => ({ ...v, done: [...v.done, id] }));
      if (x.started && !x.hidden) {
        setCheer(id);
        sound.play("pluck", 0.45);
      }
    },
    [save],
  );
  const say = useCallback(
    (id: TipId) => {
      const x = sRef.current;
      if (!x || !x.started || x.hidden || x.tips.includes(id)) return;
      save((v) => ({ ...v, tips: [...v.tips, id] }));
      setTip({ id, text: TIPS[id], key: Date.now() });
    },
    [save],
  );

  // steps the world reports, wherever they happen
  useEffect(
    () =>
      fx.on((e) => {
        if (e.type === "did") {
          if (GUIDE_STEPS.some((st) => st.id === e.what)) mark(e.what as StepId);
          if (e.what === "walk") mark("walk");
          if (e.what === "deliver") mark("courier");
          if (e.what === "pickup") say("pickup");
          if (e.what === "balloon") say("balloon");
        }
        if (e.type === "whale-seen") say("whale");
      }),
    [mark, say],
  );

  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(null), 2600);
    return () => clearTimeout(t);
  }, [cheer]);
  useEffect(() => {
    if (!tip) return;
    const t = setTimeout(() => setTip(null), 9000);
    return () => clearTimeout(t);
  }, [tip]);

  const done = useMemo(() => new Set(s?.done ?? []), [s]);
  const next = GUIDE_STEPS.find((st) => !done.has(st.id)) ?? null;
  const finished = Boolean(s) && !next;
  // the last tick earns a goodbye
  const said = useRef(false);
  useEffect(() => {
    if (finished && s?.started && !said.current && !s.tips.includes("done")) {
      said.current = true;
      say("done");
      sound.play("arrive", 0.5);
    }
  }, [finished, s, say]);

  return {
    ready: Boolean(s) && enabled,
    state: s,
    done,
    next,
    finished,
    tip,
    cheer,
    mark,
    say,
    dismissTip: () => setTip(null),
    start: () => save((v) => ({ ...v, started: true, open: true, hidden: false })),
    setOpen: (open: boolean) => save((v) => ({ ...v, open, started: true })),
    hide: () => save((v) => ({ ...v, hidden: true, open: false })),
    show: () => save((v) => ({ ...v, hidden: false, open: true, started: true })),
  };
}

export type Guide = ReturnType<typeof useFieldGuide>;

export function FieldGuide({ guide, onShow, member }: { guide: Guide; onShow: (id: StepId) => void; member: boolean }) {
  const { state, done, next, finished, tip, cheer } = guide;
  if (!guide.ready || !state || !state.started || state.hidden) return null;
  const count = done.size;
  const total = GUIDE_STEPS.length;
  const cheerStep = cheer ? GUIDE_STEPS.find((s) => s.id === cheer) : null;
  return (
    <aside className={`guide${state.open ? " is-open" : ""}`} aria-label="Field guide">
      <button className="guide-head" onClick={() => guide.setOpen(!state.open)} aria-expanded={state.open}>
        <span className="wick" aria-hidden />
        <span className="guide-title">
          <b>Field guide</b>
          <span>
            {finished ? "All done" : `${count} of ${total}`}
            {!state.open && next ? `: ${next.title}` : ""}
          </span>
        </span>
        <span className="guide-bar" aria-hidden>
          <span style={{ width: `${(count / total) * 100}%` }} />
        </span>
      </button>

      {(tip || cheerStep) && (
        <div className="guide-say" key={tip?.key ?? cheer ?? ""} role="status">
          {cheerStep && !tip ? (
            <>
              <b>Nice.</b> {cheerStep.title} is ticked off.
            </>
          ) : (
            tip?.text
          )}
          {tip && (
            <button className="link-btn" onClick={guide.dismissTip}>
              Got it
            </button>
          )}
        </div>
      )}

      {state.open && (
        <div className="guide-body">
          {next ? (
            <div className="guide-now">
              <span className="guide-kicker">Next up</span>
              <strong>{next.title}</strong>
              <p>
                {next.body}
                {next.id === "vote" && !member ? " Voting needs a member account, so for now just open a profile to see where the button lives." : ""}
              </p>
              <div className="guide-actions">
                {next.show && (
                  <button className="lit small" onClick={() => onShow(next.id)}>
                    {next.show}
                  </button>
                )}
                <button className="ghost small" onClick={() => guide.mark(next.id)}>
                  Skip
                </button>
              </div>
            </div>
          ) : (
            <div className="guide-now">
              <span className="guide-kicker">You did it</span>
              <strong>You know every corner of the islands</strong>
              <p>Wick will tuck away now. Open the guide again from the footer any time.</p>
            </div>
          )}
          <ol className="guide-list">
            {GUIDE_STEPS.map((st) => (
              <li key={st.id} className={done.has(st.id) ? "is-done" : st.id === next?.id ? "is-next" : ""}>
                <span aria-hidden>{done.has(st.id) ? "✓" : ""}</span>
                {st.title}
              </li>
            ))}
          </ol>
          <button className="link-btn guide-hide" onClick={guide.hide}>
            Hide the guide
          </button>
        </div>
      )}
    </aside>
  );
}
