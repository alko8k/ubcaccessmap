import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weathered, type Atmosphere } from "./atmosphere.ts";
import type { Campus, CampusBuilding, CampusPath } from "./campusData.ts";
import { areaGeometry, buildingGeometry, canvasTexture, groundLayer, outset, pathGeometry, tiled, tinted } from "./geometry.ts";
import { hash, seeded, START, type Point } from "./math.ts";

const WALLS = ["#e2704c", "#fbe6b8", "#2fa39b", "#f4a24c", "#f7d9c4", "#d9573f", "#8fd0c6", "#fff3da", "#e98b6d", "#5fa8d3"];
const ROOFS = ["#fff6e6", "#f6dcc0", "#d5efe9", "#ffe9b8"];
const SKY_BLUE = "#2aa9e0";
const ROADS = ["primary", "secondary", "tertiary", "residential", "living_street"];
const WALKS = ["footway", "path", "cycleway", "pedestrian"];

export const isRoad = (path: CampusPath) => ROADS.includes(path.k);
const isWalk = (path: CampusPath) => WALKS.includes(path.k);
const isClockTower = (building: CampusBuilding) => building.n?.includes("Clock Tower") ?? false;

/** Colours are decorative and picked by name. They aren't the real facades. */
export function wallColor(building: CampusBuilding, index: number) {
  if (isClockTower(building)) return "#fff3da";
  if (building.c === "NEST") return "#f4a24c";
  if (building.c === "IBLC") return "#e2704c";
  return WALLS[hash(building.c ?? building.n ?? String(index)) % WALLS.length];
}
const roofColor = (building: CampusBuilding, index: number) => ROOFS[hash(building.n ?? String(index)) % ROOFS.length];

function addGround(scene: THREE.Scene, campus: Campus, { weathering }: Atmosphere) {
  const random = seeded(3);
  const speckle = tiled(
    canvasTexture(256, 256, (g) => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = random() > 0.5 ? "#f6fbec" : "#f0f7e2";
        g.beginPath();
        g.ellipse(random() * 256, random() * 256, 3 + random() * 12, 2 + random() * 6, random() * 3, 0, 7);
        g.fill();
      }
    }),
    1 / 24,
    1 / 24,
  );
  const stripes = tiled(
    canvasTexture(32, 32, (g) => {
      g.fillStyle = "#ffd9ae";
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = "#d98d5c";
      g.fillRect(0, 0, 32, 10);
    }),
    1.2,
    1.2,
  );
  stripes.rotation = 0.6;

  const base = new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2);
  const uv = base.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6000, uv.getY(i) * 6000);

  let order = 0;
  const lay = (geometry: THREE.BufferGeometry, color: string, snow: number, map: THREE.Texture | null = null) =>
    scene.add(groundLayer(geometry, weathered(new THREE.MeshLambertMaterial({ color, map }), weathering, snow), order++));
  const area = (kind: string) => areaGeometry(campus.areas, kind);
  const paths = (test: (path: CampusPath) => boolean, grow = 0) => pathGeometry(campus.paths.filter(test), grow);

  lay(base, "#b9dd8d", 1, speckle);
  lay(area("grass"), "#a5dc72", 1, speckle);
  lay(area("wood"), "#74b95a", 0.9);
  lay(area("garden"), "#8bcf62", 0.95);
  lay(area("pitch"), "#4fb39a", 0.9);
  lay(paths((path) => isRoad(path) || path.k === "service", 0.7), "#fff2d6", 0.8);
  lay(paths(isWalk, 0.35), "#e9c68f", 0.8);
  lay(area("plaza"), "#fbe3bd", 0.45);
  lay(paths((path) => path.k === "service"), "#b9bfcb", 0.4);
  lay(paths(isRoad), "#97a1b3", 0.25);
  lay(paths(isWalk), "#fbe3bd", 0.45);
  lay(area("water"), SKY_BLUE, 0);
  lay(paths((path) => path.k === "steps"), "#ffffff", 0.3, stripes);
}

function addBuildings(scene: THREE.Scene, campus: Campus, { weathering }: Atmosphere) {
  const facade = tiled(
    canvasTexture(512, 512, (g) => {
      g.scale(2, 2);
      g.fillStyle = "#fff";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          const x = i * 128 + 24;
          const y = j * 128 + 28;
          g.fillStyle = "#fffdf4";
          g.fillRect(x - 7, y - 7, 94, 90);
          g.fillStyle = (i + j) % 2 ? "#86c0dd" : "#74b1d3";
          g.fillRect(x, y, 80, 74);
          g.fillStyle = "#b9e2f0";
          g.beginPath();
          g.moveTo(x + 12, y + 74);
          g.lineTo(x + 46, y);
          g.lineTo(x + 66, y);
          g.lineTo(x + 32, y + 74);
          g.fill();
          g.fillStyle = "#fffdf4";
          g.fillRect(x + 38, y, 5, 74);
          g.fillStyle = "#d9cdbb";
          g.fillRect(x - 9, y + 81, 98, 6);
        }
      }
    }),
    1 / 7.6,
    1 / 7.4,
  );
  facade.anisotropy = 8;
  // Bluish texels are glass: they keep their own colour by day, and about half
  // of the windows light up at night.
  const walls = weathered(new THREE.MeshLambertMaterial({ map: facade, vertexColors: true }), weathering, 0, (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        `float glass = smoothstep(0.06, 0.16, diffuseColor.b - diffuseColor.r);
        diffuseColor.rgb *= mix(vColor, vec3(1.0), glass);
        diffuseColor.rgb *= 1.0 - glass * uNight * 0.55;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float lit = step(0.5, fract(sin(dot(floor(vMapUv * 2.0), vec2(12.9898, 78.233))) * 43758.5453));
        totalEmissiveRadiance += vec3(1.0, 0.66, 0.28) * glass * lit * uNight * 0.95;`,
      );
  });
  const plain = weathered(new THREE.MeshLambertMaterial({ vertexColors: true }), weathering, 0.95);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  const main = buildingGeometry(campus.buildings, wallColor, roofColor);
  main.roofs.dispose();
  add(main.walls, walls);
  const caps = campus.buildings.map((building) => ({
    ...building,
    o: outset(building.o, 0.35),
    i: building.i?.map((hole) => outset(hole, -0.3)),
    h: building.h + 0.12,
    roof: 1 as const,
  }));
  const trim = buildingGeometry(caps, () => "#fffaf0", roofColor);
  add(trim.walls, plain);
  add(trim.roofs, plain);
}

function addClockTower(scene: THREE.Scene, campus: Campus) {
  const tower = campus.buildings.find(isClockTower);
  if (!tower) return null;
  const x = tower.o.reduce((sum, p) => sum + p[0], 0) / tower.o.length;
  const z = tower.o.reduce((sum, p) => sum + p[1], 0) / tower.o.length;
  const radius = Math.max(...tower.o.map((p) => Math.hypot(p[0] - x, p[1] - z)));
  const box = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.75, 6.4, radius * 1.75), new THREE.MeshLambertMaterial({ color: "#fff3da" }));
  box.position.set(x, tower.h - 2.6, z);
  box.castShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.3, 3.4, 4).rotateY(Math.PI / 4), new THREE.MeshLambertMaterial({ color: "#2fa39b" }));
  cap.position.set(x, tower.h + 2.3, z);
  scene.add(box, cap);

  const context = document.createElement("canvas").getContext("2d")!;
  context.canvas.width = context.canvas.height = 256;
  const map = new THREE.CanvasTexture(context.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshBasicMaterial({ map, transparent: true });
  const out = radius * 0.875 + 0.04;
  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(Math.min(2.6, radius * 0.75), 28), face);
    dial.position.set(x + Math.sin(turn) * out, tower.h - 2.6, z + Math.cos(turn) * out);
    dial.rotation.y = turn;
    scene.add(dial);
  }
  let shown = "";
  // BC stays on UTC-7 all year since 2026, which older browsers don't know, so
  // "America/Vancouver" would be an hour slow in winter. Etc/GMT signs are reversed.
  const clock = new Intl.DateTimeFormat("en-CA", { hour: "numeric", minute: "numeric", hourCycle: "h23", timeZone: "Etc/GMT+7" });
  /** The dials show the real time on campus. */
  return () => {
    const text = clock.format(new Date());
    if (text === shown) return;
    shown = text;
    const [hours, minutes] = text.split(":").map(Number);
    context.clearRect(0, 0, 256, 256);
    context.fillStyle = "#fff";
    context.strokeStyle = "#10203a";
    context.beginPath();
    context.arc(128, 128, 120, 0, 7);
    context.fill();
    context.lineWidth = 14;
    context.stroke();
    context.lineCap = "round";
    const hand = (turn: number, from: number, to: number, width: number) => {
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(128 + from * Math.sin(turn), 128 - from * Math.cos(turn));
      context.lineTo(128 + to * Math.sin(turn), 128 - to * Math.cos(turn));
      context.stroke();
    };
    for (let i = 0; i < 12; i++) hand((i * Math.PI) / 6, 92, 106, 8);
    hand(((hours % 12) + minutes / 60) * (Math.PI / 6), 0, 54, 16);
    hand(minutes * (Math.PI / 30), 0, 84, 11);
    map.needsUpdate = true;
  };
}

function addTrees(scene: THREE.Scene, campus: Campus, { weathering }: Atmosphere) {
  const random = seeded(33);
  const round = mergeGeometries([
    tinted(new THREE.CylinderGeometry(0.2, 0.32, 3, 5).translate(0, 1.5, 0), "#a9663c"),
    tinted(new THREE.IcosahedronGeometry(2.3, 1).translate(0, 4.6, 0), "#ffffff"),
    tinted(new THREE.IcosahedronGeometry(1.5, 1).translate(1.3, 3.7, 0.7), "#f2f6e4"),
  ]);
  const fir = mergeGeometries([
    tinted(new THREE.CylinderGeometry(0.25, 0.35, 2, 4).translate(0, 1, 0), "#8c5433"),
    tinted(new THREE.ConeGeometry(2.4, 5, 6).translate(0, 4, 0), "#e8f2dd"),
    tinted(new THREE.ConeGeometry(1.7, 4.4, 6).translate(0, 7, 0), "#ffffff"),
  ]);
  const leaves = weathered(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), weathering, 0.85);
  const greens = ["#5fc04e", "#7fd052", "#46ab55", "#f2b23c", "#92d65b"].map((value) => new THREE.Color(value));
  const firs = ["#2f8f5b", "#38a066", "#267a55"].map((value) => new THREE.Color(value));

  // One batch per 160 m block, so blocks off screen are skipped.
  const blocks = new Map<string, Campus["trees"]>();
  for (const tree of campus.trees) {
    const key = `${tree.wood}|${Math.floor(tree.x / 160)}|${Math.floor(tree.z / 160)}`;
    blocks.set(key, [...(blocks.get(key) ?? []), tree]);
  }
  const dummy = new THREE.Object3D();
  for (const trees of blocks.values()) {
    const wood = trees[0].wood;
    const palette = wood ? firs : greens;
    const batch = new THREE.InstancedMesh(wood ? fir : round, leaves, trees.length);
    trees.forEach((tree, i) => {
      dummy.position.set(tree.x, 0, tree.z);
      dummy.rotation.y = random() * 6;
      dummy.scale.set(tree.size, tree.size * (0.9 + random() * 0.35), tree.size);
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
      batch.setColorAt(i, palette[Math.floor(random() * palette.length)]);
    });
    batch.castShadow = true;
    batch.receiveShadow = !wood;
    batch.computeBoundingSphere();
    scene.add(batch);
  }
}

/** Lamps every 30 m or so beside streets and main walks. Placement is made up. */
function lampSpots(campus: Campus) {
  const spots: Point[] = [];
  const taken = new Set<string>();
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

function addLamps(scene: THREE.Scene, campus: Campus) {
  const spots = lampSpots(campus);
  const glowMap = canvasTexture(128, 128, (g) => {
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, "rgba(255,255,255,1)");
    fade.addColorStop(0.25, "rgba(255,255,255,.45)");
    fade.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
  });
  const glow = { color: "#ffc37a", map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const post = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.06, 0.1, 4.4, 6).translate(0, 2.2, 0),
    new THREE.MeshLambertMaterial({ color: "#33415f" }),
    spots.length,
  );
  const bulbMaterial = new THREE.MeshBasicMaterial();
  const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 8).translate(0, 4.5, 0), bulbMaterial, spots.length);
  const poolMaterial = new THREE.MeshBasicMaterial(glow);
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2), poolMaterial, spots.length);
  pool.renderOrder = -60;
  const place = new THREE.Matrix4();
  spots.forEach(([x, z], i) => {
    place.makeTranslation(x, 0, z);
    for (const batch of [post, bulb, pool]) batch.setMatrixAt(i, place);
  });
  const halos = new THREE.BufferGeometry();
  halos.setAttribute("position", new THREE.Float32BufferAttribute(spots.flatMap(([x, z]) => [x, 4.5, z]), 3));
  const haloMaterial = new THREE.PointsMaterial({ ...glow, size: 4 });
  const halo = new THREE.Points(halos, haloMaterial);
  scene.add(post, bulb, pool, halo);
  const off = new THREE.Color("#f4f1e6");
  const on = new THREE.Color("#ffe2b0");
  return (darkness: number) => {
    bulbMaterial.color.copy(off).lerp(on, darkness);
    poolMaterial.opacity = darkness * 0.42;
    haloMaterial.opacity = darkness * 0.75;
    pool.visible = halo.visible = darkness > 0.02;
  };
}

export function buildScenery(scene: THREE.Scene, campus: Campus, atmosphere: Atmosphere) {
  addGround(scene, campus, atmosphere);
  addBuildings(scene, campus, atmosphere);
  addTrees(scene, campus, atmosphere);
  const setClock = addClockTower(scene, campus);
  const setLamps = addLamps(scene, campus);
  return {
    update() {
      setClock?.();
      setLamps(atmosphere.darkness);
    },
  };
}
