import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMap } from "../api/client.ts";
import { HomePage } from "./HomePage.tsx";

// MapLibre needs WebGL, which jsdom doesn't have; the map isn't under test here.
vi.mock("../features/map/CampusMap.tsx", () => ({ CampusMap: () => null }));

vi.mock("../lib/auth.tsx", () => ({
  useAuth: () => ({ user: null, requestLink: vi.fn() }),
}));

vi.mock("../api/client.ts", () => ({
  fetchMap: vi.fn(async () => ({
    buildings: [
      {
        id: "b1",
        name: "AMS Student Nest",
        code: "NEST",
        washroomCount: 1,
        bestRank: null,
        centroidLat: 49.266,
        centroidLng: -123.249,
        footprint: null,
        heightM: 26.9,
        stepFreeAccess: "yes",
        hours: null,
      },
    ],
    washrooms: [
      {
        id: "w1",
        buildingId: "b1",
        buildingName: "AMS Student Nest",
        name: "Level 2 accessible / all-gender",
        floor: "2",
        genderType: "all_gender",
        rankLetter: null,
        latitude: 49.266,
        longitude: -123.249,
      },
    ],
  })),
  fetchWashroom: () => new Promise(() => undefined),
  fetchDevMagicLink: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function Location() {
  return <output data-testid="location" data-action={useNavigationType()}>{useLocation().search}</output>;
}

function showHome() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/"]}>
        <HomePage />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("HomePage", () => {
  it("expands mobile results and moves keyboard focus into the sheet", () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    showHome();
    const results = document.getElementById("results")!;
    expect(results.closest("[inert]")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Skip to results" }));
    expect(results.closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(results);
  });

  it("batches typing into one search and replaces history entries", async () => {
    showHome();
    const input = screen.getByRole("searchbox") as HTMLInputElement;
    expect(input.maxLength).toBe(80);
    for (const value of ["n", "ne", "nest"]) {
      fireEvent.change(input, { target: { value } });
    }
    expect(screen.getByTestId("location").getAttribute("data-action")).toBe("REPLACE");
    expect(fetchMap).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(fetchMap).toHaveBeenCalledTimes(2));
    expect(fetchMap).toHaveBeenLastCalledWith(expect.stringContaining("q=nest"));
  });

  it("selects a washroom's building too, so the map can show where it is", async () => {
    showHome();

    fireEvent.click(await screen.findByRole("button", { name: /level 2 accessible/i }));

    const search = new URLSearchParams(screen.getByTestId("location").textContent ?? "");
    expect(search.get("washroom")).toBe("w1");
    expect(search.get("building")).toBe("b1");
  });
});
