import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weathered, type Atmosphere, type Weathering } from "./atmosphere.ts";
import type { Campus } from "./campusData.ts";
import { tinted } from "./geometry.ts";
import { NOISE } from "./glsl.ts";
import { nearestOnSegment, type Point } from "./math.ts";
import { addExchange } from "./exchange.ts";
import { addRoseGarden } from "./roseGarden.ts";
import { box, outline, place, slab, type Bits, type Shape } from "./shapes.ts";

/** Four white dials showing the real time on campus. */
function makeDials(half: number, y: number, radius: number) {
  const context = document.createElement("canvas").getContext("2d")!;
  context.canvas.width = context.canvas.height = 512;
  const map = new THREE.CanvasTexture(context.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, emissive: "#fff3d6", emissiveMap: map, emissiveIntensity: 0 });
  const group = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), material);
    dial.position.set(Math.sin(turn) * half, y, Math.cos(turn) * half);
    dial.rotation.y = turn;
    group.add(dial);
  }
  let shown = "";
  // BC stays on UTC-7 all year since 2026, which older browsers don't know, so
  // "America/Vancouver" would be an hour slow in winter. Etc/GMT signs are reversed.
  const clock = new Intl.DateTimeFormat("en-CA", { hour: "numeric", minute: "numeric", hourCycle: "h23", timeZone: "Etc/GMT+7" });
  const draw = () => {
    const text = clock.format(new Date());
    if (text === shown) return;
    shown = text;
    const [hours, minutes] = text.split(":").map(Number);
    context.setTransform(2, 0, 0, 2, 0, 0);
    context.clearRect(0, 0, 256, 256);
    context.fillStyle = "#eeece2";
    context.strokeStyle = "#1c1e20";
    context.beginPath();
    context.arc(128, 128, 122, 0, 7);
    context.fill();
    context.lineWidth = 5;
    context.stroke();
    const hand = (turn: number, from: number, to: number, width: number) => {
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(128 + from * Math.sin(turn), 128 - from * Math.cos(turn));
      context.lineTo(128 + to * Math.sin(turn), 128 - to * Math.cos(turn));
      context.stroke();
    };
    for (let i = 0; i < 60; i++) hand((i * Math.PI) / 30, i % 5 ? 108 : 92, 114, i % 5 ? 2 : 8);
    hand(((hours % 12) + minutes / 60) * (Math.PI / 6), -14, 62, 11);
    hand(minutes * (Math.PI / 30), -18, 100, 7);
    map.needsUpdate = true;
  };
  return {
    group,
    update(darkness: number) {
      draw();
      material.emissiveIntensity = darkness * 0.9;
    },
  };
}

/** Ladner Clock Tower: a slim concrete shaft with a pierced strip up each side and slots under the clocks. */
function addClockTower(scene: THREE.Scene, campus: Campus, { weathering }: Atmosphere) {
  const tower = campus.buildings.find((building) => building.c === "CLCK");
  if (!tower) return null;
  const outline = tower.s?.[0][1] ?? tower.o;
  const [a, b] = outline;
  const x = outline.reduce((sum, p) => sum + p[0], 0) / outline.length;
  const z = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
  const wide = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.5;
  const top = tower.h;
  const [PALE, DARK, SHADE] = ["#928b7e", "#5f5a52", "#1d1c1b"];
  const parts = [
    box(wide + 1.2, 0.9, wide + 1.2, 0, 0.45, 0, PALE),
    box(wide * 0.84, top - 6, wide * 0.84, 0, (top - 6) / 2, 0, SHADE),
    box(wide * 1.04, 5.4, wide * 1.04, 0, top - 2.7, 0, PALE),
    box(wide * 1.1, 0.35, wide * 1.1, 0, top - 0.1, 0, DARK),
    box(wide * 0.7, 0.8, wide * 0.7, 0, top + 0.4, 0, DARK),
  ];
  const corner = wide * 0.29;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(corner, top - 5, corner, (sx * (wide - corner)) / 2, (top - 5) / 2, (sz * (wide - corner)) / 2, PALE));
  for (let side = 0; side < 4; side++) {
    const turn = (side * Math.PI) / 2;
    const add = (part: THREE.BufferGeometry) => parts.push(part.rotateY(turn));
    // Precast blocks stacked in the recess, turned so light catches alternate edges.
    for (let y = 1.6, i = 0; y < top - 10.5; y += 0.62, i++) for (const k of [-1, 0, 1]) add(box(wide * 0.125, 0.34, 0.24, k * wide * 0.145, y, wide * 0.42 + (((i + k) & 1) ? 0.12 : 0.02), (i + k) & 1 ? "#7d776b" : DARK));
    // Tall belfry slots
    for (const k of [-1.5, -0.5, 0.5, 1.5]) add(box(wide * 0.045, 4.6, 0.5, k * wide * 0.112, top - 7.9, wide * 0.44, PALE));
    add(box(wide * 0.5, 0.4, 0.5, 0, top - 10.3, wide * 0.44, PALE));
  }
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  root.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  const body = new THREE.Mesh(mergeGeometries(parts), weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }), weathering, 0.8, "props"));
  body.castShadow = body.receiveShadow = true;
  const dials = makeDials(wide * 0.52 + 0.03, top - 2.6, Math.min(1.75, wide * 0.4));
  root.add(body, dials.group);
  scene.add(root);
  return dials.update;
}

const STONE = "#8f8d87";
const PALE_STONE = "#b3b0a8";
const OAK = "#6b4526";
const LEAD = "#30373b";

/** A pointed gothic arch, `wide` across, springing at `spring` and peaking at `peak`. */
function arch(wide: number, foot: number, spring: number, peak: number) {
  const shape = new THREE.Shape();
  const half = wide / 2;
  shape.moveTo(-half, foot);
  shape.lineTo(-half, spring);
  shape.quadraticCurveTo(-half * 0.86, peak - (peak - spring) * 0.28, 0, peak);
  shape.quadraticCurveTo(half * 0.86, peak - (peak - spring) * 0.28, half, spring);
  shape.lineTo(half, foot);
  shape.closePath();
  return shape;
}
function archway(wide: number, foot: number, spring: number, peak: number, rim: number, z: number) {
  const outer = arch(wide + rim * 2, foot, spring, peak + rim * 1.3);
  outer.holes.push(new THREE.Path(arch(wide, foot, spring, peak).getPoints(10)));
  return slab(outer, 0.5, PALE_STONE, z);
}

/** The Main Library of 1925, now the middle of the Barber Learning Centre. */
function addBarber(into: Bits) {
  const OUT: Point = [-0.876, 0.483];
  const FRONT: Point = [-138.2, -132];
  const bits: Bits = { solid: [], glass: [] };
  const { solid, glass } = bits;
  const hall = -14.8;

  // Great hall: gable, corner pinnacles, and the tall traceried window
  const gable = outline([[-12.6, 19], [-12.6, 21.4], [-7.4, 21.4], [-6.6, 22.6], [0, 26.6], [6.6, 22.6], [7.4, 21.4], [12.6, 21.4], [12.6, 19]]);
  solid.push(slab(gable, 1, STONE, hall), box(14.6, 0.4, 1.3, 0, 21.2, hall + 0.6, PALE_STONE), box(0.5, 1.6, 0.5, 0, 27.2, hall + 0.5, PALE_STONE));
  for (const x of [-12.8, 12.8]) {
    solid.push(box(1.5, 25, 1.5, x, 12.5, hall + 0.6, STONE), tinted(new THREE.ConeGeometry(0.85, 2.2, 4).rotateY(Math.PI / 4).translate(x, 26.1, hall + 0.6), PALE_STONE));
  }
  for (const x of [-5.2, 5.2]) solid.push(box(0.9, 21, 0.9, x, 10.5, hall + 0.8, STONE));
  glass.push(new THREE.ShapeGeometry(arch(6.2, 9.6, 15.6, 19.6), 10).translate(0, 0, hall + 1.06));
  solid.push(archway(6.2, 9.6, 15.6, 19.6, 0.5, hall + 1));
  for (const x of [-2.2, -1.1, 0, 1.1, 2.2]) solid.push(box(0.14, 9.2 - Math.abs(x) * 1.1, 0.16, x, 9.6 + (9.2 - Math.abs(x) * 1.1) / 2, hall + 1.16, PALE_STONE));
  for (const y of [11.6, 13.6, 15.6]) solid.push(box(6.2, 0.14, 0.16, 0, y, hall + 1.16, PALE_STONE));

  // Porch: stone arch, oak doors, and steps
  solid.push(box(8.6, 9, 0.7, 0, 4.5, 0.1, STONE), box(9, 0.4, 1, 0, 9, 0.2, PALE_STONE), archway(3.2, 0.5, 3, 4.6, 0.5, 0.4), slab(arch(3.2, 0.5, 3, 4.6), 0.1, OAK, 0.42));
  for (const x of [-0.8, 0, 0.8]) solid.push(box(0.07, 3.6, 0.08, x, 2.3, 0.55, "#3b2614"));
  for (const x of [-0.8, 0.8]) glass.push(new THREE.PlaneGeometry(0.9, 0.9).translate(x, 2.9, 0.56));
  for (let i = 0; i < 3; i++) solid.push(box(6 + i * 1.2, 0.17, 0.5 + i * 0.45, 0, 0.42 - i * 0.17, 0.7 + i * 0.22, PALE_STONE));
  for (const x of [-3.6, 3.6]) solid.push(box(0.9, 10.2, 1, x, 5.1, 0.4, STONE), tinted(new THREE.ConeGeometry(0.6, 1.4, 4).rotateY(Math.PI / 4).translate(x, 10.9, 0.4), PALE_STONE));

  // Leaded bay windows either side
  for (const x of [-11, 11]) {
    solid.push(box(7, 1.6, 1.7, x, 3.6, 0.6, STONE), box(7.4, 0.35, 1.9, x, 4.5, 0.65, PALE_STONE), box(7.4, 1.1, 1.9, x, 9.6, 0.65, STONE), box(7, 2.8, 1.5, x, 1.4, 0.5, STONE));
    solid.push(box(6.4, 4.6, 1.2, x, 6.8, 0.6, LEAD));
    glass.push(new THREE.PlaneGeometry(6.2, 4.4).translate(x, 6.85, 1.24));
    for (let k = 0; k <= 5; k++) solid.push(box(0.2, 4.6, 0.2, x - 3.2 + k * 1.28, 6.8, 1.3, PALE_STONE));
    solid.push(box(6.6, 0.18, 0.2, x, 7.7, 1.3, PALE_STONE));
  }
  place(bits, into, FRONT, OUT);

  // The 2008 wings: glass bays leaning out from the white panels
  for (const [middle, count] of [[[-151, -174.3], 4], [[-111.5, -100.5], 3]] as [Point, number][]) {
    const wing: Bits = { solid: [], glass: [] };
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * 9.2;
      const lean = (shape: Shape) => shape.rotateX(0.06).translate(x, 1.2, 0.9);
      wing.solid.push(lean(box(7.4, 13.2, 1.8, 0, 6.6, -0.3, "#d6d9d8")));
      wing.glass.push(lean(new THREE.PlaneGeometry(7, 12.6).translate(0, 6.6, 0.63)));
      for (let k = 0; k <= 5; k++) wing.solid.push(lean(box(0.09, 12.8, 0.34, -3.5 + k * 1.4, 6.6, 0.72, "#e8ebea")));
      for (let k = 0; k <= 4; k++) wing.solid.push(lean(box(7.2, 0.12, 0.26, 0, 0.3 + k * 3.15, 0.72, "#e8ebea")));
    }
    place(wing, into, middle, OUT);
  }
}

/** Koerner Library: the glass barrel vault over a concrete frame in the middle of each long side. */
function addKoerner(into: Bits) {
  const OUT: Point = [0.892, -0.452];
  const bits: Bits = { solid: [], glass: [] };
  const { solid, glass } = bits;
  const depth = 21;
  const radius = 8.2;
  const from = Math.PI * 0.18;
  const span = Math.PI * 0.64;
  // CylinderGeometry runs along y, so it's laid down to point out of the wall.
  const vault = new THREE.CylinderGeometry(radius, radius, depth, 28, 1, true, from + Math.PI / 2, span);
  glass.push(vault.rotateX(Math.PI / 2).translate(0, 21, 0));
  for (let k = 0; k <= 7; k++) {
    solid.push(tinted(new THREE.TorusGeometry(radius + 0.05, 0.09, 6, 24, span).rotateZ(from).translate(0, 21, -depth / 2 + (k * depth) / 7), "#aab4b5"));
  }
  for (let k = 0; k <= 8; k++) {
    const turn = from + (k / 8) * span;
    solid.push(box(0.09, 0.09, depth, Math.cos(turn) * (radius + 0.05), 21 + Math.sin(turn) * (radius + 0.05), 0, "#aab4b5"));
  }
  for (const side of [-1, 1]) {
    for (const x of [-6.4, 6.4]) solid.push(box(1.7, 24.6, 1.2, x, 12.3, side * 8.7, "#6e7072"));
    solid.push(box(11, 0.8, 0.9, 0, 17.2, side * 8.6, "#6e7072"), box(12, 0.9, 1.4, 0, 4.9, side * 8.9, "#cfcfca"));
  }
  const centre: Point = [-287, -48.4];
  place(bits, into, centre, OUT);
}

/** The Nest's timber zigzag roof along its long glass side. */
function addNest(into: Bits) {
  const bits: Bits = { solid: [], glass: [] };
  const teeth = 13;
  const wide = 57 / teeth;
  for (let i = 0; i < teeth; i++) {
    const x = (i - teeth / 2) * wide;
    const shape = outline(([[0, 24.7], [0, 25.2], [wide * 0.62, 27.2], [wide, 25.2], [wide, 24.7], [wide * 0.62, 26.7]] as Point[]).map(([dx, y]) => [x + dx, y]));
    bits.solid.push(slab(shape, 6.5, "#a8672f", -4.2));
  }
  place(bits, into, [118.6, -57.4], [0.885, -0.466]);
}

/** Painted parts with the streaks and speckle of real stone, concrete, and timber. */
const stained = (weathering: Weathering) =>
  weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), weathering, 0.8, "stained", (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSpot;\n${NOISE}`).replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      vec2 at = vec2(vSpot.x + vSpot.z, vSpot.y * 0.35 + (vSpot.x - vSpot.z) * 0.25);
      diffuseColor.rgb *= (0.78 + 0.4 * fbm(at * 1.3)) * mix(0.9 + 0.2 * noise(at * 34.0), 1.0, smoothstep(0.01, 0.06, length(fwidth(vSpot))));`,
    );
  });

/** Building names in raised white letters over each entrance. */
function addNames(scene: THREE.Scene, signs: { text: string; at: Point; out: Point }[], { night }: Weathering) {
  const [WIDE, TALL, ACROSS] = [512, 44, 4];
  const canvas = document.createElement("canvas").getContext("2d")!;
  const down = Math.ceil(signs.length / ACROSS);
  canvas.canvas.width = WIDE * ACROSS;
  canvas.canvas.height = TALL * down;
  canvas.fillStyle = "#23282c";
  canvas.fillRect(0, 0, WIDE * ACROSS, TALL * down);
  canvas.fillStyle = "#f4f4f1";
  canvas.textAlign = "center";
  canvas.textBaseline = "middle";
  const planes = signs.map(({ text, at, out }, i) => {
    const [column, row] = [i % ACROSS, Math.floor(i / ACROSS)];
    let size = 30;
    do canvas.font = `650 ${size}px "Atkinson Hyperlegible Next Variable", sans-serif`;
    while (canvas.measureText(text).width > WIDE - 24 && size-- > 12);
    canvas.fillText(text, (column + 0.5) * WIDE, (row + 0.54) * TALL);
    const plane = new THREE.PlaneGeometry(5.4, 0.46);
    const uv = plane.attributes.uv;
    for (let k = 0; k < 4; k++) uv.setXY(k, (column + uv.getX(k)) / ACROSS, 1 - (row + 1 - uv.getY(k)) / down);
    return plane.translate(0, 3.42, 2.02).rotateY(Math.atan2(out[0], out[1])).translate(at[0], 0, at[1]);
  });
  const map = new THREE.CanvasTexture(canvas.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0 });
  scene.add(new THREE.Mesh(mergeGeometries(planes), material));
  return () => {
    material.emissiveIntensity = night.value * 0.8;
  };
}

/** A way in at each washroom building, on the wall nearest its door on the map. */
function addEntrances(into: Bits, campus: Campus) {
  const signs: { text: string; at: Point; out: Point }[] = [];
  for (const door of campus.doors) {
    let best = { distance: Infinity, x: 0, z: 0, out: [0, 1] as Point };
    for (const building of campus.buildings) {
      if (building.c !== door.code || building.roof) continue;
      building.o.forEach((a, i) => {
        const b = building.o[(i + 1) % building.o.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < 4) return;
        const hit = nearestOnSegment(door.x, door.z, a, b);
        // Keep the doorway clear of corners.
        const t = Math.min(1 - 2.2 / length, Math.max(2.2 / length, hit.t));
        const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const distance = Math.hypot(door.x - x, door.z - z);
        if (distance >= best.distance) return;
        let out: Point = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
        if (campus.collider.buildingAt(x + out[0], z + out[1])) out = [-out[0], -out[1]];
        best = { distance, x, z, out };
      });
    }
    if (best.distance > 25) continue;
    const old = door.code === "CHEM";
    const bits: Bits = { solid: [], glass: [] };
    if (old) {
      bits.solid.push(archway(3, 0, 2.7, 4.1, 0.55, 0.05), slab(arch(3, 0, 2.7, 4.1), 0.1, OAK, 0.1));
    } else {
      bits.solid.push(box(3.9, 3.05, 0.3, 0, 1.52, 0.1, "#2c3033"), box(5.6, 0.24, 2, 0, 3.12, 0.95, "#6d7276"), box(5.6, 0.52, 0.12, 0, 3.42, 1.95, "#23282c"));
      for (const x of [-2.5, 2.5]) bits.solid.push(box(0.12, 3.05, 0.12, x, 1.52, 1.8, "#4a5054"));
      const name = campus.buildings.find((building) => building.c === door.code)?.n;
      if (name) signs.push({ text: name, at: [best.x, best.z], out: best.out });
      bits.glass.push(new THREE.PlaneGeometry(3.6, 2.85).translate(0, 1.46, 0.27));
      for (const x of [-1.8, -0.9, 0, 0.9, 1.8]) bits.solid.push(box(0.09, 2.95, 0.1, x, 1.48, 0.29, "#454b4f"));
      for (const x of [-0.12, 0.12]) bits.solid.push(box(0.04, 0.7, 0.06, x, 1.15, 0.37, "#c9cdd0"));
      bits.solid.push(box(3.7, 0.08, 0.1, 0, 2.25, 0.29, "#454b4f"));
    }
    place(bits, into, [best.x, best.z], best.out);
  }
  return signs;
}

export function addLandmarks(scene: THREE.Scene, campus: Campus, atmosphere: Atmosphere) {
  const { weathering } = atmosphere;
  const bits: Bits = { solid: [], glass: [] };
  addBarber(bits);
  addKoerner(bits);
  addNest(bits);
  addExchange(bits);
  addRoseGarden(scene, bits, weathering);
  const setNames = addNames(scene, addEntrances(bits, campus), weathering);
  const solid = new THREE.Mesh(mergeGeometries(bits.solid), stained(weathering));
  solid.castShadow = solid.receiveShadow = true;
  const panes = bits.glass.map((shape) => {
    const pane = shape.index ? shape.toNonIndexed() : shape;
    for (const name of ["uv", "color"]) pane.deleteAttribute(name);
    return pane;
  });
  const glassMaterial = new THREE.MeshStandardMaterial({ color: "#7fa3ae", roughness: 0.05, metalness: 0.88, side: THREE.DoubleSide, emissive: "#ffcf8f", emissiveIntensity: 0 });
  const glass = new THREE.Mesh(mergeGeometries(panes), glassMaterial);
  glass.receiveShadow = true;
  scene.add(solid, glass);
  const setClock = addClockTower(scene, campus, atmosphere);
  return (darkness: number) => {
    glassMaterial.emissiveIntensity = darkness * 0.42;
    setClock?.(darkness);
    setNames();
  };
}
