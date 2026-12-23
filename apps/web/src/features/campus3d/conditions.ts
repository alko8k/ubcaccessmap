import type { CampusWeather } from "@ubc-access-map/shared";

const LAT = 49.2662;
const LNG = -123.2512;
const RAD = Math.PI / 180;

export type Sun = { /** Degrees above the horizon. */ altitude: number; /** Degrees clockwise from north. */ azimuth: number };

/** Where the sun is over campus. Good to about a degree (NOAA's short formula). */
export function sunAt(date: Date): Sun {
  const days = date.getTime() / 86400000 - 10957.5;
  const anomaly = (357.529 + 0.98560028 * days) * RAD;
  const longitude = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = (23.439 - 0.00000036 * days) * RAD;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude));
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude));
  const sidereal = (280.46061837 + 360.98564736629 * days + LNG) * RAD;
  const hour = sidereal - ascension;
  const altitude = Math.asin(
    Math.sin(LAT * RAD) * Math.sin(declination) + Math.cos(LAT * RAD) * Math.cos(declination) * Math.cos(hour),
  );
  const azimuth = Math.atan2(
    -Math.sin(hour),
    Math.tan(declination) * Math.cos(LAT * RAD) - Math.sin(LAT * RAD) * Math.cos(hour),
  );
  return { altitude: altitude / RAD, azimuth: ((azimuth / RAD) % 360 + 360) % 360 };
}

/** What the sky should look like. Amounts run from 0 to 1. */
export type Sky = {
  label: string;
  cloud: number;
  rain: number;
  snow: number;
  /** Snow lying on the ground. */
  snowCover: number;
  fog: number;
  /** Metres per second, x east and z south. */
  wind: { x: number; z: number };
};

const CALM = { cloud: 0, rain: 0, snow: 0, snowCover: 0, fog: 0, wind: { x: 1, z: 0.5 } };

export const WEATHER_MODES = ["live", "sunny", "cloudy", "rain", "snow", "fog"] as const;
export type WeatherMode = (typeof WEATHER_MODES)[number];
export const TIME_MODES = ["live", "day", "sunset", "night"] as const;
export type TimeMode = (typeof TIME_MODES)[number];

const PRESETS: Record<Exclude<WeatherMode, "live">, Sky> = {
  sunny: { ...CALM, label: "Sunny", cloud: 0.1 },
  cloudy: { ...CALM, label: "Cloudy", cloud: 1 },
  rain: { ...CALM, label: "Rain", cloud: 1, rain: 0.7, fog: 0.2, wind: { x: 3, z: 1 } },
  snow: { ...CALM, label: "Snow", cloud: 1, snow: 0.7, snowCover: 1, fog: 0.25 },
  fog: { ...CALM, label: "Fog", cloud: 0.8, fog: 1 },
};

const SUNS: Record<Exclude<TimeMode, "live">, Sun> = {
  day: { altitude: 46, azimuth: 218 },
  sunset: { altitude: 3.5, azimuth: 262 },
  night: { altitude: -30, azimuth: 330 },
};

/** Light, moderate, heavy, for each family of WMO codes. */
const RAIN: Record<number, number> = {
  51: 0.15, 53: 0.25, 55: 0.35, 56: 0.2, 57: 0.35, 61: 0.35, 63: 0.6, 65: 1, 66: 0.35, 67: 0.8,
  80: 0.4, 81: 0.65, 82: 1, 95: 0.85, 96: 0.9, 99: 1,
};
const SNOW: Record<number, number> = { 71: 0.35, 73: 0.65, 75: 1, 77: 0.3, 85: 0.4, 86: 0.9 };

export function describe(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code === 56 || code === 57) return "Freezing drizzle";
  if (code >= 51 && code <= 55) return "Drizzle";
  if (code === 66 || code === 67) return "Freezing rain";
  if (code === 61) return "Light rain";
  if (code === 63) return "Rain";
  if (code === 65) return "Heavy rain";
  if (code >= 80 && code <= 82) return "Showers";
  if (code === 71) return "Light snow";
  if (code === 73 || code === 77) return "Snow";
  if (code === 75) return "Heavy snow";
  if (code === 85 || code === 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Cloudy";
}

export function skyFromWeather(weather: CampusWeather): Sky {
  const { code } = weather;
  const rain = RAIN[code] ?? 0;
  const snow = SNOW[code] ?? 0;
  // Bearing is where the wind comes from, so it blows the opposite way.
  const speed = weather.windKmh / 3.6;
  const from = weather.windFromDeg * RAD;
  return {
    label: describe(code),
    cloud: Math.max(weather.cloudCover / 100, rain || snow ? 0.85 : 0),
    rain,
    snow,
    snowCover: weather.snowDepthM >= 0.01 ? 1 : snow ? 0.5 : 0,
    fog: code === 45 || code === 48 ? 1 : Math.max(rain, snow) * 0.3,
    wind: { x: -Math.sin(from) * speed, z: Math.cos(from) * speed },
  };
}

/** The sky to show. With live weather missing, it falls back to fair skies. */
export function resolveSky(mode: WeatherMode, live: CampusWeather | undefined): Sky {
  if (mode !== "live") return PRESETS[mode];
  return live ? skyFromWeather(live) : { ...PRESETS.sunny, label: "Weather unavailable", cloud: 0.35 };
}

export function resolveSun(mode: TimeMode, now: Date): Sun {
  return mode === "live" ? sunAt(now) : SUNS[mode];
}
