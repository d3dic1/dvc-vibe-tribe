/**
 * Island swap day: every UTC day the map pairs islands up, the same for everyone,
 * and each island's signpost points at its partner for the day.
 */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function swapDay(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

/** roomId -> partner roomId for the given day */
export function swapPartners(ids: string[], day = swapDay()): Map<string, string> {
  const list = [...ids].sort();
  let h = 2166136261;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = seeded(h);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  const out = new Map<string, string>();
  for (let i = 0; i + 1 < list.length; i += 2) {
    out.set(list[i], list[i + 1]);
    out.set(list[i + 1], list[i]);
  }
  // an odd one out joins the first pair's island for the day
  if (list.length % 2 && list.length > 1) out.set(list[list.length - 1], list[0]);
  return out;
}
