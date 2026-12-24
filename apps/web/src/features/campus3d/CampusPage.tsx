import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Accessibility, Cloud, CloudFog, CloudRain, Map as MapIcon, Moon, Navigation, Palette, Snowflake, Sun, UserRound, X } from "lucide-react";
import { Link } from "react-router-dom";
import { fetchMap, fetchWeather } from "../../api/client.ts";
import { useAuth } from "../../lib/auth.tsx";
import { useDocumentTitle } from "../../lib/useDocumentTitle.ts";
import { NARROW_QUERY, prefersReducedMotion, useMediaQuery } from "../../lib/useMediaQuery.ts";
import { AuthDialog } from "../auth/AuthDialog.tsx";
import { BuildingPanel } from "../buildings/BuildingPanel.tsx";
import { defaultFilters, mapQueryString } from "../../lib/filters.ts";
import { AddWashroomDialog } from "../washrooms/AddWashroomDialog.tsx";
import { DetailPanel } from "../washrooms/DetailPanel.tsx";
import type { Avatar } from "./avatar.ts";
import { CharacterCreator } from "./CharacterCreator.tsx";
import { resolveSky, resolveSun, TIME_MODES, WEATHER_MODES, type Sky, type TimeMode, type WeatherMode } from "./conditions.ts";
import { FILTER_NAMES, FILTERS, nextFilter } from "./filters.ts";
import { loadAvatar, loadFilter, loadStamps, saveAvatar, saveFilter, saveStamps } from "./storage.ts";
import { loadCampus } from "./world/campusData.ts";
import { startCampus, type CampusGame, type Place } from "./world/engine.ts";
import "./campus3d.css";

const WEATHER_NAMES: Record<WeatherMode, string> = { live: "Live at UBC", sunny: "Sunny", cloudy: "Cloudy", rain: "Rain", snow: "Snow", fog: "Fog" };
const TIME_NAMES: Record<TimeMode, string> = { live: "Live at UBC", day: "Day", sunset: "Sunset", night: "Night" };
/** How far you can walk before an open panel closes behind you. */
const LEAVE = 14;

function SkyIcon({ sky, night }: { sky: Sky; night: boolean }) {
  const Icon = sky.snow ? Snowflake : sky.rain ? CloudRain : sky.fog > 0.5 ? CloudFog : sky.cloud > 0.5 ? Cloud : night ? Moon : Sun;
  return <Icon aria-hidden="true" size={20} />;
}

export function CampusPage() {
  useDocumentTitle("3D campus");
  const { user } = useAuth();
  const narrow = useMediaQuery(NARROW_QUERY);
  const touch = useMediaQuery("(pointer: coarse)");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [game, setGame] = useState<CampusGame | null>(null);
  const [startError, setStartError] = useState(false);

  const campusQuery = useQuery({ queryKey: ["campus3d"], queryFn: loadCampus, staleTime: Infinity });
  const mapSearch = mapQueryString(defaultFilters);
  const mapQuery = useQuery({ queryKey: ["map", mapSearch], queryFn: () => fetchMap(mapSearch) });
  const weatherQuery = useQuery({ queryKey: ["weather"], queryFn: fetchWeather, refetchInterval: 10 * 60 * 1000, retry: 1 });

  const [near, setNear] = useState<Place | null>(null);
  const [street, setStreet] = useState("");
  const [route, setRoute] = useState<{ code: string; left: number } | null>(null);
  const [openBuildingId, setOpenBuildingId] = useState<string | null>(null);
  const [openWashroomId, setOpenWashroomId] = useState<string | null>(null);
  const [avatar, setAvatar] = useState(loadAvatar);
  const [creating, setCreating] = useState(false);
  const [stamps, setStamps] = useState(loadStamps);
  const [newStamp, setNewStamp] = useState<string | null>(null);
  const [hint, setHint] = useState(true);
  const [weatherMode, setWeatherMode] = useState<WeatherMode>("live");
  const [timeMode, setTimeMode] = useState<TimeMode>("live");
  const [night, setNight] = useState(false);
  const [filter, setFilter] = useState(loadFilter);
  const [authOpen, setAuthOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  const campus = campusQuery.data;
  const map = mapQuery.data;
  const places = useMemo<Place[]>(() => {
    if (!campus || !map) return [];
    return campus.doors.flatMap((door) => {
      const building = map.buildings.find((item) => item.code === door.code && item.washroomCount > 0);
      return building ? [{ door, buildingId: building.id, name: building.name, rank: building.bestRank }] : [];
    });
  }, [campus, map]);
  const withStall = useMemo(() => {
    const ids = new Set(
      map?.washrooms
        .filter((washroom) => washroom.attributes.some((fact) => fact.key === "accessibleStall" && fact.value === "yes"))
        .map((washroom) => washroom.buildingId),
    );
    return places.filter((place) => ids.has(place.buildingId));
  }, [map, places]);

  const closePanel = useCallback(() => {
    setOpenBuildingId(null);
    setOpenWashroomId(null);
  }, []);

  function open(place: Place) {
    setCreating(false);
    setHint(false);
    setOpenWashroomId(null);
    setOpenBuildingId(place.buildingId);
    if (stamps.includes(place.door.code)) return;
    const next = [...stamps, place.door.code];
    setStamps(next);
    saveStamps(next);
    setNewStamp(place.door.code);
    game?.celebrate();
  }

  // The engine outlives renders, so it calls whatever the latest render left here.
  const actRef = useRef(() => {});
  useEffect(() => {
    actRef.current = () => {
      if (creating) return;
      if (openBuildingId) closePanel();
      else if (near) open(near);
    };
  });

  /* The scene starts once and is then driven through `game`. */
  const [startAvatar] = useState(avatar);
  useEffect(() => {
    if (!campus || !rootRef.current || !minimapRef.current) return;
    let started: CampusGame | null = null;
    try {
      started = startCampus({
        root: rootRef.current,
        minimap: minimapRef.current,
        campus,
        avatar: startAvatar,
        touch,
        still: prefersReducedMotion(),
        onNear: setNear,
        onAct: () => actRef.current(),
        onMove: () => setHint(false),
        onNextFilter: () => setFilter(nextFilter),
        onStreet: setStreet,
        onRoute: setRoute,
      });
    } catch (error) {
      console.error(error);
    }
    setGame(started);
    setStartError(!started);
    if (import.meta.env.DEV) Object.assign(window, { campusGame: started });
    return () => started?.dispose();
  }, [campus, touch, startAvatar]);

  useEffect(() => game?.setPlaces(places), [game, places]);
  useEffect(() => game?.setAvatar(avatar), [game, avatar]);
  useEffect(() => game?.setMirror(creating), [game, creating]);
  useEffect(() => {
    game?.setFilter(filter);
    saveFilter(filter);
  }, [game, filter]);

  const panelOpen = creating || openBuildingId !== null;
  useEffect(() => {
    const root = rootRef.current;
    if (!game || !root) return;
    game.setInset(panelOpen && !narrow ? 420 : 0, panelOpen && narrow ? root.clientHeight * 0.55 : 0);
  }, [game, narrow, panelOpen]);

  const sky = useMemo(() => resolveSky(weatherMode, weatherQuery.data), [weatherMode, weatherQuery.data]);
  useEffect(() => {
    if (!game) return;
    const apply = () => {
      const sun = resolveSun(timeMode, new Date());
      game.setSky(sky, sun);
      setNight(sun.altitude < -0.8);
    };
    apply();
    const timer = window.setInterval(apply, 30_000);
    return () => window.clearInterval(timer);
  }, [game, sky, timeMode]);

  // Walking away closes the panel, unless a vote or report is being filled in.
  const openPlace = places.find((place) => place.buildingId === openBuildingId);
  useEffect(() => {
    if (!game || !openPlace) return;
    const timer = window.setInterval(() => {
      const typing = document.activeElement?.closest(".detail-card form, dialog[open]");
      if (!typing && game.distanceTo(openPlace.door) > LEAVE) closePanel();
    }, 400);
    return () => window.clearInterval(timer);
  }, [game, openPlace, closePanel]);

  useEffect(() => {
    if (!newStamp) return;
    const timer = window.setTimeout(() => setNewStamp(null), 3000);
    return () => window.clearTimeout(timer);
  }, [newStamp]);

  function changeAvatar(next: Avatar) {
    setAvatar(next);
    saveAvatar(next);
  }

  const building = map?.buildings.find((item) => item.id === openBuildingId);
  const collected = places.filter((place) => stamps.includes(place.door.code)).length;
  const routeName = places.find((place) => place.door.code === route?.code)?.name;
  const temperature = weatherMode === "live" && weatherQuery.data ? `${Math.round(weatherQuery.data.temperatureC)}°C` : null;
  const skyName = night && sky.label === "Sunny" ? "Clear" : sky.label;
  const failed = campusQuery.isError || mapQuery.isError || startError;
  const [streetName, ...otherNames] = street.split(" - ");

  return (
    <div className={panelOpen ? "campus3d has-panel" : "campus3d"}>
      <h1 className="sr-only">3D campus</h1>
      <div className="c3-stage" ref={rootRef} role="application" aria-label="3D campus you can walk around. For a list of washrooms, use the map page." />

      <div className="c3-left">
        <Link to="/" className="c3-card c3-link">
          <MapIcon aria-hidden="true" size={18} />
          2D map
        </Link>
        <details className="c3-card c3-weather" name="c3-look">
          <summary>
            <SkyIcon sky={sky} night={night} />
            <span>
              <strong>{temperature ? `${temperature}, ${skyName.toLowerCase()}` : skyName}</strong>
              <small>{weatherMode === "live" && timeMode === "live" ? "Live at UBC" : "Change weather and time"}</small>
            </span>
          </summary>
          <fieldset className="c3-field">
            <legend>Weather</legend>
            <div className="c3-choices">
              {WEATHER_MODES.map((mode) => (
                <label key={mode} className={weatherMode === mode ? "chip is-on" : "chip"}>
                  <input type="radio" className="sr-only" name="c3-weather" checked={weatherMode === mode} onChange={() => setWeatherMode(mode)} />
                  {WEATHER_NAMES[mode]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="c3-field">
            <legend>Time of day</legend>
            <div className="c3-choices">
              {TIME_MODES.map((mode) => (
                <label key={mode} className={timeMode === mode ? "chip is-on" : "chip"}>
                  <input type="radio" className="sr-only" name="c3-time" checked={timeMode === mode} onChange={() => setTimeMode(mode)} />
                  {TIME_NAMES[mode]}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="hint">
            Weather by <a href="https://open-meteo.com/">Open-Meteo</a>
          </p>
        </details>
        <details className="c3-card c3-weather c3-filters" name="c3-look">
          <summary aria-label={`Filter: ${FILTERS[filter].name}`}>
            <Palette aria-hidden="true" size={20} />
            <span className="c3-label">
              <strong>Filter</strong>
              <small aria-live="polite">{FILTERS[filter].name}</small>
            </span>
          </summary>
          <fieldset className="c3-field">
            <legend>Filter</legend>
            <div className="c3-choices">
              {FILTER_NAMES.map((name) => (
                <label key={name} className={filter === name ? "chip is-on" : "chip"}>
                  <input type="radio" className="sr-only" name="c3-filter" checked={filter === name} onChange={() => setFilter(name)} />
                  {FILTERS[name].name}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="hint">
            {FILTERS[filter].about} {!touch && "Press F for the next one."}
          </p>
        </details>
      </div>

      <div className="c3-right">
        <canvas ref={minimapRef} className="c3-minimap" width={296} height={296} role="img" aria-label="Minimap. The way you face is up." />
        <p className="c3-card c3-chip">
          {collected} of {places.length} stamps
        </p>
        {street && (
          <p className="c3-card c3-chip c3-street">
            <strong>{streetName}</strong>
            {otherNames.length > 0 && <span>{otherNames.join(" ")}</span>}
          </p>
        )}
      </div>

      <div className="c3-actions">
        {!creating && (
          <button type="button" className="c3-card c3-btn" aria-label="Character" onClick={() => { closePanel(); setCreating(true); setHint(false); }}>
            <UserRound aria-hidden="true" size={18} />
            <span className="c3-label">Character</span>
          </button>
        )}
        {touch && avatar.moves !== "wheelchair" && !panelOpen && (
          <button type="button" className="c3-card c3-btn" onClick={() => game?.jump()}>
            Jump
          </button>
        )}
      </div>

      <div className="c3-go">
        {route ? (
          <div className="c3-card c3-route" role="status">
            <span>
              <strong>{routeName ?? route.code}</strong>
              <small>{Math.max(5, Math.round(route.left / 5) * 5)} m away · avoids mapped stairs, slopes not checked</small>
            </span>
            <button type="button" className="icon-btn" aria-label="Stop the route" onClick={() => game?.stopRoute()}>
              <X aria-hidden="true" size={18} />
            </button>
          </div>
        ) : (
          places.length > 0 && !creating && (
            <>
              <button type="button" className="c3-card c3-btn c3-btn--main" onClick={(event) => { event.currentTarget.blur(); game?.startRoute(places.map((place) => place.door)); }}>
                <Navigation aria-hidden="true" size={18} />
                Nearest washroom
              </button>
              {withStall.length > 0 && (
                <button type="button" className="c3-card c3-btn" onClick={(event) => { event.currentTarget.blur(); game?.startRoute(withStall.map((place) => place.door)); }}>
                  <Accessibility aria-hidden="true" size={18} />
                  Nearest accessible stall
                </button>
              )}
            </>
          )
        )}
      </div>

      {near && !panelOpen && (
        <button type="button" className="c3-card c3-prompt" onClick={() => open(near)}>
          <kbd>{touch ? "Tap" : "E"}</kbd>
          See washrooms in {near.name}
        </button>
      )}
      {hint && !near && !panelOpen && game && (
        <p className="c3-hint">
          {touch
            ? "Use the stick to move and drag anywhere to look around"
            : `WASD or arrows to move, Shift to go faster, ${avatar.moves === "wheelchair" ? "" : "Space to jump, "}drag to look around`}
        </p>
      )}
      {newStamp && (
        <p className="c3-card c3-stamp" role="status">
          <b aria-hidden="true">{newStamp}</b>
          <span>
            <strong>New stamp!</strong>
            <small>{collected === places.length ? "That’s every building. Well done!" : `${places.length - collected} buildings to go`}</small>
          </span>
        </p>
      )}

      {failed ? (
        <div className="c3-cover" role="alert">
          <p>{startError ? "The 3D campus needs WebGL, which this browser has turned off." : "Couldn’t load the 3D campus right now."}</p>
          <Link to="/" className="btn btn--primary">Use the 2D map</Link>
        </div>
      ) : (
        !game && <p className="c3-cover" role="status">Building the campus…</p>
      )}

      {creating && <CharacterCreator avatar={avatar} onChange={changeAvatar} onClose={() => setCreating(false)} />}
      {!creating && building && (
        <div className="detail-card">
          {openWashroomId ? (
            <DetailPanel
              key={openWashroomId}
              washroomId={openWashroomId}
              onClose={() => setOpenWashroomId(null)}
              onDismiss={closePanel}
              onNeedAuth={() => setAuthOpen(true)}
            />
          ) : (
            <BuildingPanel
              building={building}
              washrooms={map?.washrooms.filter((washroom) => washroom.buildingId === building.id) ?? []}
              onSelectWashroom={setOpenWashroomId}
              onAddWashroom={() => (user ? setAdding(true) : setAuthOpen(true))}
              onClose={closePanel}
            />
          )}
        </div>
      )}
      {building && <AddWashroomDialog key={building.id} building={building} open={adding} onClose={() => setAdding(false)} />}
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />

      <p className="c3-credit">
        Shapes ©{" "}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
      </p>
    </div>
  );
}
