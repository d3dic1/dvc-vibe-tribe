/** What the weather is doing over an island, from a WMO weather code (as Open-Meteo reports it). */

export type IslandWeather = { place: string; temp: number; code: number; isDay: boolean; wind: number };
export type WeatherKind = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

export function weatherKind(code: number): WeatherKind {
  if (code <= 1) return "clear";
  if (code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "cloudy";
}

const WORDS: Record<WeatherKind, [string, string]> = {
  clear: ["sunny", "a clear night"],
  partly: ["sun and cloud", "a few clouds"],
  cloudy: ["cloudy", "cloudy"],
  fog: ["foggy", "foggy"],
  drizzle: ["drizzling", "drizzling"],
  rain: ["raining", "raining"],
  snow: ["snowing", "snowing"],
  storm: ["a thunderstorm", "a thunderstorm"],
};

/** "Ontario: 4° and snowing right now" */
export function weatherLine(w: IslandWeather) {
  const k = weatherKind(w.code);
  const words = WORDS[k][w.isDay ? 0 : 1];
  return `${w.place}: ${Math.round(w.temp)}° and ${words} right now`;
}
