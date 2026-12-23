import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weathered, type Atmosphere } from "./atmosphere.ts";
import type { Campus, Prop, PropKind } from "./campusData.ts";
import { canvasTexture, tinted } from "./geometry.ts";
import { nearestOnSegment, seeded, START, type Point } from "./math.ts";
import { isRoad } from "./paths.ts";

const STEEL = "#8b9094";
const BLACK = "#23262a";
const TIMBER = "#8a6a4a";
const CEDAR = "#7d5a3c";
const GRANITE = "#8f8d87";
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const tube = (top: number, bottom: number, h: number, x: number, y: number, z: number, color: string, sides = 10) =>
  tinted(new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y + h / 2, z), color);

function lathe(points: Point[], color: string, sides = 14) {
  return tinted(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides), color);
}

const SHAPES: Partial<Record<PropKind, () => THREE.BufferGeometry>> = {
  bench: () =>
    mergeGeometries([
      ...[-0.16, -0.05, 0.06, 0.17].map((z) => box(1.8, 0.04, 0.09, 0, 0.45, z, TIMBER)),
      ...[0.62, 0.75, 0.88].map((y, i) => box(1.8, 0.09, 0.03, 0, y, -0.24 - i * 0.025, TIMBER)),
      ...[-0.72, 0.72].flatMap((x) => [box(0.06, 0.44, 0.42, x, 0.22, 0, BLACK), box(0.05, 0.55, 0.05, x, 0.68, -0.27, BLACK)]),
    ]),
  rack: () =>
    mergeGeometries(
      [-1.4, -0.7, 0, 0.7, 1.4].flatMap((x) => [
        tinted(new THREE.TorusGeometry(0.33, 0.028, 6, 14, Math.PI).rotateY(Math.PI / 2).translate(x, 0.5, 0), STEEL),
        tube(0.028, 0.028, 0.5, x, 0, 0.33, STEEL, 6),
        tube(0.028, 0.028, 0.5, x, 0, -0.33, STEEL, 6),
      ]),
    ),
  bollard: () => mergeGeometries([tube(0.09, 0.1, 0.9, 0, 0, 0, BLACK), tinted(new THREE.SphereGeometry(0.095, 10, 6).translate(0, 0.9, 0), "#c9c9c4")]),
  hydrant: () =>
    mergeGeometries([tube(0.11, 0.13, 0.6, 0, 0, 0, "#a8281f"), tinted(new THREE.SphereGeometry(0.125, 10, 7).translate(0, 0.62, 0), "#a8281f"), tinted(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8).rotateZ(Math.PI / 2).translate(0, 0.44, 0), "#a8281f")]),
  bin: () => mergeGeometries([tube(0.27, 0.23, 0.85, 0, 0.05, 0, BLACK, 14), tube(0.3, 0.3, 0.07, 0, 0.9, 0, "#3a3f44", 14)]),
  flag: () =>
    mergeGeometries([
      tube(0.05, 0.11, 15, 0, 0, 0, "#c9cdd0"),
      tinted(new THREE.SphereGeometry(0.12, 10, 8).translate(0, 15.1, 0), "#d8c27a"),
      box(0.62, 1.4, 0.02, 0.42, 14, 0, "#c8242b"),
      box(1.2, 1.4, 0.02, 1.33, 14, 0, "#f0f0ee"),
      box(0.62, 1.4, 0.02, 2.24, 14, 0, "#c8242b"),
      box(0.36, 0.5, 0.03, 1.33, 14.02, 0, "#c8242b"),
    ]),
  // A plain cedar pole. The real carvings belong to their makers and aren't copied here.
  pole: () => mergeGeometries([tube(0.42, 0.62, 15.5, 0, 0.3, 0, CEDAR, 16), tube(1.1, 1.2, 0.3, 0, 0, 0, GRANITE, 16)]),
  cairn: () => mergeGeometries([box(2.1, 0.4, 2.1, 0, 0.2, 0, GRANITE), tinted(new THREE.CylinderGeometry(0.62, 1.1, 2.4, 4).rotateY(Math.PI / 4).translate(0, 1.6, 0), "#9c9a92")]),
  goddess: () =>
    mergeGeometries([
      box(1.5, 1.1, 1.5, 0, 0.55, 0, GRANITE),
      lathe([[0, 1.1], [0.5, 1.1], [0.42, 1.8], [0.27, 2.3], [0.3, 2.65], [0.12, 2.86], [0.1, 2.95], [0, 2.95]], "#dcdbd5"),
      tinted(new THREE.SphereGeometry(0.17, 12, 9).translate(0, 3.08, 0), "#dcdbd5"),
      tinted(new THREE.CylinderGeometry(0.05, 0.08, 0.9, 8).rotateZ(-0.25).translate(0.28, 3.05, 0), "#dcdbd5"),
      tinted(new THREE.ConeGeometry(0.13, 0.34, 8).translate(0.4, 3.62, 0), "#dcdbd5"),
    ]),
  fountain: () =>
    mergeGeometries([
      tinted(new THREE.RingGeometry(4.6, 5.3, 40).rotateX(-Math.PI / 2).translate(0, 0.55, 0), GRANITE),
      tinted(new THREE.CylinderGeometry(5.3, 5.3, 0.55, 40, 1, true).translate(0, 0.275, 0), GRANITE),
      tinted(new THREE.CylinderGeometry(4.6, 4.6, 0.55, 40, 1, true).scale(-1, 1, 1).translate(0, 0.275, 0), "#6d6b66"),
      tube(0.5, 0.75, 1.5, 0, 0, 0, GRANITE, 14),
      tube(1.1, 0.35, 0.25, 0, 1.4, 0, GRANITE, 18),
    ]),
};

/** Lamps every 30 m or so beside streets and main walks, wherever the map has none. */
function lampSpots(campus: Campus) {
  const spots: Point[] = campus.props.filter(([kind]) => kind === "lamp").map(([, x, z]) => [x, z]);
  const taken = new Set(spots.map(([x, z]) => `${Math.round(x / 15)},${Math.round(z / 15)}`));
  for (const path of campus.paths) {
    if (path.area || !(isRoad(path) || path.k === "pedestrian")) continue;
    let due = 12;
    for (let i = 1; i < path.p.length; i++) {
      const [a, b] = [path.p[i - 1], path.p[i]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; due < length; due += 30) {
        const side = (spots.length % 2 ? 1 : -1) * (path.w / 2 + 0.9);
        const x = a[0] + ((b[0] - a[0]) * due - (b[1] - a[1]) * side) / length;
        const z = a[1] + ((b[1] - a[1]) * due + (b[0] - a[0]) * side) / length;
        const key = `${Math.round(x / 15)},${Math.round(z / 15)}`;
        if (taken.has(key) || campus.collider.buildingAt(x, z) || Math.hypot(x - START.x, z - START.z) < 14) continue;
        taken.add(key);
        spots.push([x, z]);
      }
      due -= length;
    }
  }
  return spots;
}

function addLamps(scene: THREE.Scene, campus: Campus, touch: boolean) {
  const spots = lampSpots(campus);
  const glowMap = canvasTexture(128, 128, (g) => {
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, "rgba(255,255,255,1)");
    fade.addColorStop(0.2, "rgba(255,255,255,.38)");
    fade.addColorStop(0.5, "rgba(255,255,255,.1)");
    fade.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
  });
  const glow = { color: "#ffc98c", map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
  // UBC's own lamps: a black post with a pale globe under a dark cap.
  const post = new THREE.InstancedMesh(
    mergeGeometries([
      tube(0.055, 0.075, 3.9, 0, 0, 0, BLACK, 10),
      tube(0.1, 0.13, 0.7, 0, 0, 0, BLACK, 10),
      tube(0.12, 0.06, 0.16, 0, 3.86, 0, BLACK, 10),
      tinted(new THREE.SphereGeometry(0.262, 14, 6, 0, Math.PI * 2, 0, 1.1).translate(0, 4.24, 0), BLACK),
    ]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }),
    spots.length,
  );
  post.castShadow = true;
  const bulbMaterial = new THREE.MeshStandardMaterial({ color: "#f2efe6", roughness: 0.35, emissive: "#ffd9a6" });
  const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.25, 16, 12).translate(0, 4.24, 0), bulbMaterial, spots.length);
  const poolMaterial = new THREE.MeshBasicMaterial(glow);
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(19, 19).rotateX(-Math.PI / 2), poolMaterial, spots.length);
  pool.renderOrder = -60;
  const place = new THREE.Matrix4();
  spots.forEach(([x, z], i) => {
    place.makeTranslation(x, 0, z);
    for (const batch of [post, bulb, pool]) batch.setMatrixAt(i, place);
  });
  const halos = new THREE.BufferGeometry();
  halos.setAttribute("position", new THREE.Float32BufferAttribute(spots.flatMap(([x, z]) => [x, 4.24, z]), 3));
  const haloMaterial = new THREE.PointsMaterial({ ...glow, size: 4.2 });
  const halo = new THREE.Points(halos, haloMaterial);
  scene.add(post, bulb, pool, halo);

  // The nearest few lamps also cast real light on walls, trees, and people.
  const lights = Array.from({ length: touch ? 2 : 5 }, () => {
    const light = new THREE.PointLight("#ffcf98", 0, 24, 1.7);
    scene.add(light);
    return light;
  });
  let due = 0;
  let nearest: { x: number; z: number; away: number }[] = [];
  return (darkness: number, focus: { x: number; z: number }) => {
    bulbMaterial.emissiveIntensity = darkness * 2.6;
    poolMaterial.opacity = darkness * 0.3;
    haloMaterial.opacity = darkness * 0.55;
    pool.visible = halo.visible = darkness > 0.02;
    if (due-- <= 0) {
      due = 8;
      nearest = spots.map(([x, z]) => ({ x, z, away: Math.hypot(x - focus.x, z - focus.z) })).sort((a, b) => a.away - b.away).slice(0, lights.length + 1);
    }
    // Each light fades out before a nearer lamp takes it, so none of them pop.
    const limit = nearest[lights.length]?.away ?? 60;
    lights.forEach((light, i) => {
      const lamp = nearest[i];
      if (!lamp) return;
      light.position.set(lamp.x, 4.1, lamp.z);
      const away = Math.hypot(lamp.x - focus.x, lamp.z - focus.z);
      light.intensity = darkness * 42 * Math.min(1, Math.max(0, (limit - away) / 8));
    });
  };
}

export function addProps(scene: THREE.Scene, campus: Campus, { weathering }: Atmosphere, touch: boolean) {
  const random = seeded(12);
  const material = weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }), weathering, 0.8, "props");
  const dummy = new THREE.Object3D();
  const walks = campus.paths.filter((path) => !path.area);
  /** Benches and racks without a mapped direction turn to face the closest path. */
  const facing = ([kind, x, z, degrees]: Prop) => {
    if (degrees !== undefined) return Math.PI - (degrees * Math.PI) / 180;
    if (kind !== "bench" && kind !== "rack") return kind === "flag" ? -0.6 : random() * 6.3;
    let best = { distance: Infinity, x, z };
    for (const path of walks) for (let i = 1; i < path.p.length; i++) {
      const hit = nearestOnSegment(x, z, path.p[i - 1], path.p[i]);
      if (hit.distance < best.distance) best = hit;
    }
    return Math.atan2(best.x - x, best.z - z);
  };
  for (const kind of Object.keys(SHAPES) as PropKind[]) {
    const spots = campus.props.filter((prop) => prop[0] === kind);
    if (!spots.length) continue;
    const batch = new THREE.InstancedMesh(SHAPES[kind]!(), material, spots.length);
    spots.forEach((prop, i) => {
      dummy.position.set(prop[1], 0, prop[2]);
      dummy.rotation.y = facing(prop);
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
    });
    batch.castShadow = batch.receiveShadow = true;
    scene.add(batch);
  }
  const water = new THREE.MeshStandardMaterial({ color: "#2c4a4f", roughness: 0.08 });
  const basins = campus.props.filter(([kind]) => kind === "fountain");
  for (const [, x, z] of basins) {
    const pool = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40).rotateX(-Math.PI / 2).translate(x, 0.42, z), water);
    pool.receiveShadow = true;
    scene.add(pool);
  }
  return addLamps(scene, campus, touch);
}
