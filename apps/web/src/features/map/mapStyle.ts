import type { StyleSpecification } from "maplibre-gl";
import style from "@ubc-access-map/shared/map-style.json";

/**
 * A deliberately sparse light basemap.
 *
 * We used to load OpenFreeMap's `positron` style and invert the canvas in CSS
 * to darken it, which meant every overlay colour had to be pre-inverted too.
 * Drawing our own style instead keeps the rank colours honest and strips the
 * basemap down to ground, water, green space, roads, and building shapes — no
 * POIs, no road names, no boundaries. The only text on the map is ours.
 *
 * Two levels of building: every OSM building gets a soft fill and outline so
 * the campus reads at a glance, and the app's own buildings (drawn on top in
 * CampusMap) get a full-strength edge, 3:1 against the ground.
 *
 * The style itself lives in packages/shared/map-style.json so the iOS app
 * loads exactly the same file.
 */
export const campusStyle = style as StyleSpecification;

/** Outline around badges and washroom dots, separating them from the map. */
export const MAP_HALO = "#ffffff";
