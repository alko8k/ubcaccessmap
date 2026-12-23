import { Router } from "express";
import { z } from "zod";
import type { CampusWeather } from "@ubc-access-map/shared";
import { HttpError } from "../errors.js";

/*
 * Weather goes through this API rather than straight from the browser, so
 * visitors' addresses aren't sent to a third party, the page's
 * Content-Security-Policy stays 'self', and one request serves everyone.
 * Open-Meteo is free for non-commercial use, needs no key, and asks for credit.
 */
const SOURCE =
  "https://api.open-meteo.com/v1/forecast?latitude=49.2606&longitude=-123.246" +
  "&current=temperature_2m,precipitation,snow_depth,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m" +
  "&timeformat=unixtime&timezone=GMT";
const FRESH_MS = 10 * 60 * 1000;
/** Old weather beats none for a while, but not for hours. */
const USABLE_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 5000;

const sourceSchema = z.object({
  current: z.object({
    time: z.number(),
    temperature_2m: z.number(),
    precipitation: z.number(),
    snow_depth: z.number().nullish(),
    weather_code: z.number(),
    cloud_cover: z.number(),
    wind_speed_10m: z.number(),
    wind_direction_10m: z.number(),
  }),
});

async function load(fetcher: typeof fetch): Promise<CampusWeather> {
  const response = await fetcher(SOURCE, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`Weather source answered ${response.status}`);
  }
  const { current } = sourceSchema.parse(await response.json());
  return {
    code: current.weather_code,
    temperatureC: current.temperature_2m,
    cloudCover: current.cloud_cover,
    precipitationMm: current.precipitation,
    snowDepthM: current.snow_depth ?? 0,
    windKmh: current.wind_speed_10m,
    windFromDeg: current.wind_direction_10m,
    observedAt: new Date(current.time * 1000).toISOString(),
  };
}

export function weatherRouter(fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  const router = Router();
  let cached: { at: number; weather: CampusWeather } | null = null;
  let pending: Promise<CampusWeather> | null = null;

  router.get("/api/weather", async (_request, response, next) => {
    try {
      if (!cached || now() - cached.at > FRESH_MS) {
        try {
          pending ??= load(fetcher);
          cached = { at: now(), weather: await pending };
        } catch (error) {
          console.error("[weather]", error instanceof Error ? error.message : error);
          if (!cached || now() - cached.at > USABLE_MS) {
            throw new HttpError(503, "Live weather isn't available right now.");
          }
        } finally {
          pending = null;
        }
      }
      response.set("Cache-Control", "public, max-age=300, s-maxage=600, stale-while-revalidate=1800");
      response.status(200).json(cached.weather);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
