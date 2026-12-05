import type { PublicRoom } from "./rooms";

/**
 * Plain-words matching for "what do you need?": each word of the need is looked for in a room's
 * name, category, skills, tagline and story, weighted by where it turns up. No AI, no network.
 */

const STOP = new Set(
  "a an and are as at be but by can do for from get have help i im in is it looking me my need needs of on or our please some someone something that the their them to want we who with would you your".split(" "),
);

/** a rough stem, so "designer", "designs" and "designing" meet at "design" */
function stem(w: string) {
  return w.replace(/(ing|ers|er|es|s|ed|ly)$/, "").slice(0, 8);
}
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9+#\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem)
    .filter((w) => w.length > 1);

export type Match = { room: PublicRoom; score: number };

export function matchNeed(rooms: PublicRoom[], need: string, limit = 3): Match[] {
  const want = [...new Set(words(need))];
  if (!want.length) return [];
  return rooms
    .map((room) => {
      const p = room.profile;
      const fields: [string | undefined, number][] = [
        [p.name, 3],
        [p.category, 3],
        [(p.skills ?? []).join(" "), 3],
        [p.tagline, 2],
        [p.story, 1],
      ];
      let score = 0;
      let hits = 0;
      for (const w of want) {
        let best = 0;
        for (const [text, weight] of fields) {
          if (!text) continue;
          const ws = words(text);
          if (ws.includes(w)) best = Math.max(best, weight);
          else if (w.length >= 4 && ws.some((x) => x.startsWith(w) || w.startsWith(x))) best = Math.max(best, weight * 0.6);
        }
        if (best) hits++;
        score += best;
      }
      // rooms that cover more of the need come first
      return { room, score: score * (hits / want.length) };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
