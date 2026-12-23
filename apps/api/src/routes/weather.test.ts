import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../middleware/errorHandler.js";
import { weatherRouter } from "./weather.js";

const MINUTE = 60 * 1000;
const current = {
  time: 1798041600,
  temperature_2m: 2.7,
  precipitation: 0.4,
  snow_depth: null,
  weather_code: 61,
  cloud_cover: 100,
  wind_speed_10m: 16.5,
  wind_direction_10m: 84,
};
const good = () => new Response(JSON.stringify({ current }));

function setup(fetcher: () => Promise<Response>) {
  const clock = { now: 0 };
  const spy = vi.fn(fetcher);
  const app = express();
  app.use(weatherRouter(spy as never, () => clock.now));
  app.use(errorHandler);
  return { app, clock, spy };
}

describe("GET /api/weather", () => {
  it("returns the current conditions and lets the CDN cache them", async () => {
    const { app } = setup(async () => good());
    const response = await request(app).get("/api/weather");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      code: 61,
      temperatureC: 2.7,
      cloudCover: 100,
      precipitationMm: 0.4,
      snowDepthM: 0,
      windKmh: 16.5,
      windFromDeg: 84,
      observedAt: "2026-12-23T16:00:00.000Z",
    });
    expect(response.headers["cache-control"]).toContain("s-maxage=600");
  });

  it("asks the source again only after 10 minutes", async () => {
    const { app, clock, spy } = setup(async () => good());
    await request(app).get("/api/weather");
    clock.now = 9 * MINUTE;
    await request(app).get("/api/weather");
    expect(spy).toHaveBeenCalledTimes(1);
    clock.now = 11 * MINUTE;
    await request(app).get("/api/weather");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("serves the last weather through a short outage, then says it is unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let up = true;
    const { app, clock } = setup(async () => (up ? good() : new Response("", { status: 500 })));
    await request(app).get("/api/weather");
    up = false;
    clock.now = 30 * MINUTE;
    expect((await request(app).get("/api/weather")).status).toBe(200);
    clock.now = 61 * MINUTE;
    const response = await request(app).get("/api/weather");
    expect(response.status).toBe(503);
    expect(response.headers["cache-control"]).toBeUndefined();
  });

  it("refuses an answer it doesn't understand", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { app } = setup(async () => new Response(JSON.stringify({ current: {} })));
    expect((await request(app).get("/api/weather")).status).toBe(503);
  });
});
