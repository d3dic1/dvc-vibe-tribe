import { NextResponse } from "next/server";
import { listPublicRooms } from "@/lib/rooms";
import type { IslandWeather } from "@/lib/weather";

/**
 * The real weather where each owner is, for islands whose profile gives a location or country.
 * Open-Meteo is free and needs no key. Places are looked up once; the weather is kept for 20 minutes.
 */

type Geo = { lat: number; lon: number; name: string } | null;
type G = typeof globalThis & { __vtGeo2?: Map<string, Geo>; __vtWx?: Map<string, { at: number; w: Omit<IslandWeather, "place"> | null }> };
const g = globalThis as G;
const geoCache = (g.__vtGeo2 ??= new Map());
const wxCache = (g.__vtWx ??= new Map());
const FRESH = 20 * 60_000;

type Hit = { latitude: number; longitude: number; name: string; country?: string; admin1?: string };
async function search(name: string): Promise<Hit[] | null> {
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=20&language=en&format=json&name=${encodeURIComponent(name)}`, {
      signal: AbortSignal.timeout(4000),
    });
    return ((await r.json()) as { results?: Hit[] }).results ?? [];
  } catch {
    return null;
  }
}

async function geocode(place: string): Promise<Geo> {
  if (geoCache.has(place)) return geoCache.get(place)!;
  // "Ontario, Canada": find an Ontario in Canada, not the first Ontario in the world
  const parts = place.split(",").map((s) => s.trim()).filter(Boolean);
  const [head, ...rest] = parts;
  const same = (a?: string, b?: string) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
  const hits = await search(head);
  if (hits === null) return null; // offline: try again next time
  let found: Geo = null;
  const hit = rest.length ? hits.find((h) => rest.some((q) => same(h.country, q) || same(h.admin1, q))) : hits[0];
  if (hit) found = { lat: hit.latitude, lon: hit.longitude, name: head };
  else if (rest.length) {
    // the region itself is not a town: fall back to the country, and say so
    const wide = (await search(rest[rest.length - 1])) ?? [];
    if (wide[0]) found = { lat: wide[0].latitude, lon: wide[0].longitude, name: rest[rest.length - 1] };
  }
  geoCache.set(place, found);
  return found;
}

async function current(geo: NonNullable<Geo>) {
  const key = `${geo.lat.toFixed(2)},${geo.lon.toFixed(2)}`;
  const hit = wxCache.get(key);
  if (hit && Date.now() - hit.at < FRESH) return hit.w;
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,weather_code,is_day,wind_speed_10m`,
      { signal: AbortSignal.timeout(4000) },
    );
    const j = (await r.json()) as { current?: { temperature_2m: number; weather_code: number; is_day: number; wind_speed_10m: number } };
    const c = j.current;
    const w = c ? { temp: c.temperature_2m, code: c.weather_code, isDay: c.is_day === 1, wind: c.wind_speed_10m } : null;
    wxCache.set(key, { at: Date.now(), w });
    return w;
  } catch {
    return hit?.w ?? null;
  }
}

export async function GET() {
  const rooms = await listPublicRooms();
  const out: Record<string, IslandWeather> = {};
  await Promise.all(
    rooms.map(async (r) => {
      const place = (r.profile.location || r.profile.country || "").trim();
      if (!place) return;
      const geo = await geocode(place);
      if (!geo) return;
      const w = await current(geo);
      if (w) out[r.id] = { place: geo.name, ...w };
    }),
  );
  return NextResponse.json({ weather: out }, { headers: { "cache-control": "public, max-age=300" } });
}
