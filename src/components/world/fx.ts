import type { Anim } from "./Avatar";

/**
 * A tiny event bus between the screen chrome and the 3D world, for one-off moments:
 * petals when someone votes, a paper plane carrying a note, a launch firework, an emote.
 */
export type Emote = "wave" | "cheer" | "yes" | "sit";
export const EMOTES: { id: Emote; label: string; key: string; bubble: string | null }[] = [
  { id: "wave", label: "Wave", key: "1", bubble: "Hi!" },
  { id: "cheer", label: "Cheer", key: "2", bubble: "Woo!" },
  { id: "yes", label: "Nod", key: "3", bubble: "Yes!" },
  { id: "sit", label: "Sit down", key: "4", bubble: null },
];
export const EMOTE_ANIM: Record<Emote, Anim> = { wave: "interact-left", cheer: "jump", yes: "emote-yes", sit: "sit" };

export type FxEvent =
  | { type: "petals"; roomId: string }
  /** coins given to a room: a shower of gold */
  | { type: "coins"; roomId: string }
  | { type: "plane"; roomId: string; from: [number, number] | null; mine: boolean }
  | { type: "firework"; roomId: string }
  | { type: "emote"; actor: string; emote: Emote }
  /** someone said something in island chat: a speech bubble over them */
  | { type: "say"; actor: string; text: string }
  | { type: "landed"; roomId: string }
  | { type: "whale" }
  | { type: "whale-seen" }
  | { type: "rainbow" }
  | { type: "shooting-star" }
  /** the visitor did something the field guide teaches (walk, balloon, ...) */
  | { type: "did"; what: string };

class Bus {
  private listeners = new Set<(e: FxEvent) => void>();
  on(fn: (e: FxEvent) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  emit(e: FxEvent) {
    this.listeners.forEach((l) => l(e));
  }
}
export const fx = new Bus();

/** the live state of the sky, read every frame by anything that glows at night or gets wet */
export const atmo = { night: 0, rain: 0, hour: 6.5 };

/**
 * The breeze: a slow swell with gusts riding on it, stronger in the rain. 0 is still air, about 1
 * is a proper gust. Pure function of time, so every tree and cloud agrees without a shared clock.
 */
export function windAt(t: number) {
  const swell = 0.5 + 0.5 * Math.sin(t * 0.13) * Math.sin(t * 0.071 + 1.3);
  const gust = Math.max(0, Math.sin(t * 0.47 + Math.sin(t * 0.19) * 2)) ** 3;
  return Math.min(1.4, swell * 0.55 + gust * 0.6 + atmo.rain * 0.35);
}

export type TimeMode = "live" | "dawn" | "day" | "golden" | "night";
export type WeatherMode = "live" | "clear" | "rain";
export const TIME_MODES: { id: TimeMode; label: string }[] = [
  { id: "live", label: "Your clock" },
  { id: "dawn", label: "Dawn" },
  { id: "day", label: "Midday" },
  { id: "golden", label: "Golden hour" },
  { id: "night", label: "Night" },
];
