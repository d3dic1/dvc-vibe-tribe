import type { Profile } from "./spec";

/**
 * Opening hours, worked out in the owner's time zone and shown in the visitor's:
 * "Open now, until 5:30 pm" or "Back tomorrow at 9:00 am".
 */
export type Hours = NonNullable<Profile["hours"]>;
export type OpenStatus = { open: boolean; until: Date | null; next: Date | null };

const fmts = new Map<string, Intl.DateTimeFormat>();
function parts(tz: string, d: Date) {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    fmts.set(tz, f);
  }
  const p = f.formatToParts(d);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.find((x) => x.type === "weekday")!.value);
  const h = Number(p.find((x) => x.type === "hour")!.value);
  const m = Number(p.find((x) => x.type === "minute")!.value);
  return { wd, min: h * 60 + m };
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function isOpenAt(h: Hours, d: Date): boolean {
  const { wd, min } = parts(h.tz, d);
  const o = toMin(h.open);
  const c = toMin(h.close);
  if (o === c) return h.days.includes(wd);
  if (c > o) return h.days.includes(wd) && min >= o && min < c;
  // past midnight: open from o today, or until c on the morning after an open day
  return (h.days.includes(wd) && min >= o) || (h.days.includes((wd + 6) % 7) && min < c);
}

/** find the next change of state, to the minute, within the coming 8 days */
function nextChange(h: Hours, from: Date, open: boolean): Date | null {
  const step = 15 * 60_000;
  let t = Math.ceil(from.getTime() / step) * step;
  const end = from.getTime() + 8 * 864e5;
  for (; t < end; t += step) {
    if (isOpenAt(h, new Date(t)) !== open) {
      let lo = t - step;
      // narrow it to the minute
      for (let u = lo + 60_000; u <= t; u += 60_000) if (isOpenAt(h, new Date(u)) !== open) return new Date(u);
      return new Date(t);
    }
  }
  return null;
}

export function openStatus(h: Hours | undefined, now = new Date()): OpenStatus | null {
  if (!h) return null;
  try {
    const open = isOpenAt(h, now);
    const change = nextChange(h, now, open);
    return { open, until: open ? change : null, next: open ? null : change };
  } catch {
    return null; // an unknown time zone
  }
}

const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function dayWord(d: Date, now: Date) {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((b - a) / 864e5);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  return d.toLocaleDateString([], { weekday: "long" });
}

/** short label in the visitor's own time */
export function openLabel(s: OpenStatus | null, now = new Date()): string | null {
  if (!s) return null;
  if (s.open) return s.until ? `Open now, until ${dayWord(s.until, now) === "today" ? "" : dayWord(s.until, now) + " "}${time(s.until)}` : "Open now";
  return s.next ? `Back ${dayWord(s.next, now)} at ${time(s.next)}` : "Closed for now";
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** the owner's own hours, e.g. "Mon to Fri, 09:00 to 17:30 (Brussels time)" */
export function hoursSummary(h: Hours): string {
  const d = [...h.days].sort();
  const run = d.length > 2 && d.every((v, i) => i === 0 || v === d[i - 1] + 1);
  const days = d.length === 7 ? "Every day" : run ? `${DAY[d[0]]} to ${DAY[d[d.length - 1]]}` : d.map((x) => DAY[x]).join(", ");
  const city = h.tz.split("/").pop()?.replace(/_/g, " ");
  return `${days}, ${h.open} to ${h.close}${city ? ` (${city} time)` : ""}`;
}
