import { describe, expect, it } from "vitest";
import type { CampusWeather } from "@ubc-access-map/shared";
import { resolveSky, skyFromWeather, sunAt } from "./conditions.ts";

const weather: CampusWeather = {
  code: 0,
  temperatureC: 5,
  cloudCover: 10,
  precipitationMm: 0,
  snowDepthM: 0,
  windKmh: 36,
  windFromDeg: 270,
  observedAt: "2026-12-23T16:00:00.000Z",
};

describe("sunAt", () => {
  it("puts the December noon sun low in the south", () => {
    const sun = sunAt(new Date("2026-12-23T20:12:00Z"));
    expect(sun.altitude).toBeCloseTo(17.3, 0);
    expect(Math.abs(sun.azimuth - 180)).toBeLessThan(2);
  });

  it("matches the published Vancouver sunrise and sunset", () => {
    // Dec 23, 2026: up at 16:06 UTC, down at 00:17 UTC. Refraction puts the
    // geometric sun about 0.8 degrees below the horizon at both.
    for (const time of ["2026-12-23T16:06:00Z", "2026-12-24T00:17:00Z"]) {
      expect(Math.abs(sunAt(new Date(time)).altitude + 0.8)).toBeLessThan(0.6);
    }
  });

  it("puts the June noon sun high, and the evening sun in the west", () => {
    expect(sunAt(new Date("2026-06-21T20:14:00Z")).altitude).toBeCloseTo(64.2, 0);
    const evening = sunAt(new Date("2026-06-22T03:00:00Z")).azimuth;
    expect(evening).toBeGreaterThan(270);
    expect(evening).toBeLessThan(310);
  });
});

describe("skyFromWeather", () => {
  it("blows a west wind towards the east", () => {
    const { wind } = skyFromWeather(weather);
    expect(wind.x).toBeCloseTo(10);
    expect(wind.z).toBeCloseTo(0);
  });

  it("rains harder for heavier codes and always clouds over", () => {
    const light = skyFromWeather({ ...weather, code: 61 });
    const heavy = skyFromWeather({ ...weather, code: 65 });
    expect(heavy.rain).toBeGreaterThan(light.rain);
    expect(light.cloud).toBeGreaterThan(0.8);
    expect(light.snow).toBe(0);
  });

  it("keeps lying snow after it stops snowing", () => {
    const sky = skyFromWeather({ ...weather, snowDepthM: 0.05 });
    expect(sky).toMatchObject({ snow: 0, snowCover: 1, label: "Clear" });
  });
});

describe("resolveSky", () => {
  it("says so when live weather is missing, and lets a preset win", () => {
    expect(resolveSky("live", undefined).label).toBe("Weather unavailable");
    expect(resolveSky("snow", weather).snow).toBeGreaterThan(0);
  });
});
