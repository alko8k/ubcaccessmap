import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weathered, type Weathering } from "./atmosphere.ts";
import { bumped, NOISE } from "./glsl.ts";
import { BEDS, GARDEN, GARDEN_TURN, HEDGES, KERB, PERGOLA, PERGOLAS, PORTALS, POT, POTS, RING, ROSES } from "./layout.ts";
import { seeded, type Point } from "./math.ts";
import { outset } from "./outline.ts";
import { season } from "./plants.ts";
import { tinted } from "./geometry.ts";
import { box, raised, tube, type Bits, type Shape } from "./shapes.ts";

const CONCRETE = "#aaa69b";
const PILLAR = "#a39c8e";
const SOIL = "#4a3729";
const TIMBER = "#8b8474";
const STEEL = "#7c9393";
const BOX_HEDGE = "#50702b";
const TALL_HEDGE = "#3d5a2a";
/** Each bed's main colour, then the mixed centre and the north rows. */
const BLOOMS = [["#c21f35", "#d63a4c"], ["#e0647e", "#f0a3b1"], ["#d8432c", "#ee7a50"], ["#c92f4b", "#f3c1c9"], ["#e8502f", "#f0c33c"], ["#f1ead9", "#e893a6"], ["#cf2440", "#f0c33c"]];
const PETUNIAS = ["#8a2a8f", "#c23a8d", "#5f2a86", "#e26bb0"];

const circle = (radius: number, sides = 40): Point[] => Array.from({ length: sides }, (_, i) => [radius * Math.cos((i * 2 * Math.PI) / sides), radius * Math.sin((i * 2 * Math.PI) / sides)]);

/** The ring in the middle: a raised round bed, four lit pillars, and steel arches crossing over it. */
function addRing(solid: Shape[], hedge: Shape[], glass: Shape[]) {
  solid.push(raised(circle(RING), 0, 0.46, CONCRETE, [circle(RING - 0.5)]), raised(circle(RING - 0.4), 0, 0.4, SOIL));
  hedge.push(raised(circle(RING - 0.5), 0.38, 0.5, BOX_HEDGE, [circle(RING - 0.95)]));
  const reach = 1.72;
  for (let i = 0; i < 4; i++) {
    const turn = Math.PI / 4 + (i * Math.PI) / 2;
    const add = (part: Shape, into = solid) => into.push(part.rotateY(turn));
    add(tube(0.23, 0.25, 2.25, reach, 0.4, 0, PILLAR, 18));
    add(box(0.68, 0.13, 0.68, reach, 2.71, 0, PILLAR));
    add(box(0.54, 0.1, 0.54, reach, 2.6, 0, PILLAR));
    // Shaded lamps on the inner face
    add(tube(0.13, 0.19, 0.28, reach - 0.36, 2.1, 0, "#5f7f93", 12));
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 12).translate(reach - 0.36, 2.08, 0), glass);
    // Low arches from each pillar to the next
    const chord = (reach * Math.SQRT2) / 2;
    solid.push(tinted(new THREE.TorusGeometry(chord, 0.035, 6, 20, Math.PI).scale(1, 0.95, 1).translate(0, 2.78, chord), STEEL).rotateY((i * Math.PI) / 2));
  }
  for (const turn of [Math.PI / 4, -Math.PI / 4]) for (const [radius, tall] of [[reach + 0.1, 1.08], [reach - 0.1, 0.92]]) solid.push(tinted(new THREE.TorusGeometry(radius, 0.04, 6, 28, Math.PI).scale(1, tall, 1).translate(0, 2.78, 0), STEEL).rotateY(turn));
  solid.push(tinted(new THREE.SphereGeometry(0.11, 12, 8).translate(0, 2.78 + (reach + 0.1) * 1.08 + 0.1, 0), STEEL));
}

/** Weathered timber on concrete columns, with rafters across the top. */
function addPergola(solid: Shape[], [u, v]: Point) {
  const { wide, long } = PERGOLA;
  for (const x of [-1, 1]) {
    for (const z of [-1, 0, 1]) solid.push(tube(0.17, 0.19, 2.25, u + x * (wide / 2 - 0.2), 0, v + z * (long / 2 - 0.6), PILLAR, 14), box(0.5, 0.12, 0.5, u + x * (wide / 2 - 0.2), 2.3, v + z * (long / 2 - 0.6), PILLAR));
    for (const off of [-0.11, 0.11]) solid.push(box(0.09, 0.26, long + 0.5, u + x * (wide / 2 - 0.2) + off, 2.49, v, TIMBER));
  }
  for (let i = 0; i <= 10; i++) solid.push(box(wide + 0.9, 0.2, 0.08, u, 2.7, v - long / 2 + (i * long) / 10, TIMBER));
  for (const x of [-0.9, -0.3, 0.3, 0.9]) solid.push(box(0.06, 0.06, long + 0.4, u + x, 2.83, v, "#7d7667"));
}

function hedgeMaterial(weathering: Weathering) {
  return weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), weathering, 0.8, "hedge", (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vSpot;\nfloat leafy;\n${NOISE}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 fine = vSpot * 24.0, turn = abs(normalize(cross(dFdx(vSpot), dFdy(vSpot))));
        float blur = smoothstep(0.02, 0.12, length(fwidth(vSpot)));
        vec2 face = turn.y > 0.6 ? fine.xz : turn.x > turn.z ? fine.zy : fine.xy;
        leafy = mix(noise(face) * 0.55 + noise(face * 2.3 + 5.0) * 0.45, 0.5, blur);
        diffuseColor.rgb *= (0.35 + leafy * 1.2) * (0.75 + 0.5 * fbm(vSpot.xz * 1.7 + vSpot.y));`)
      .replace("#include <normal_fragment_maps>", bumped("leafy * 0.03"));
  });
}

/** UBC Rose Garden, on the roof of the underground parkade. The real garden sits in a dip; the game's ground is flat. */
export function addRoseGarden(scene: THREE.Scene, into: Bits, weathering: Weathering, date = new Date()) {
  const local: Bits = { solid: [], glass: [] };
  const { solid, glass } = local;
  const hedge: Shape[] = [];
  addRing(solid, hedge, glass);
  for (const ring of BEDS) {
    solid.push(raised(ring, 0, 0.44, CONCRETE, [outset(ring, -0.42)]), raised(outset(ring, -0.35), 0, 0.38, SOIL));
    hedge.push(raised(outset(ring, -0.42), 0.36, 0.44, BOX_HEDGE, [outset(ring, -0.86)]));
  }
  for (const [u, v] of POTS) solid.push(tube(POT - 0.12, POT - 0.24, 0.5, u, 0, v, CONCRETE, 36), tube(POT, POT, 0.12, u, 0.46, v, "#b5b1a6", 36), tube(POT - 0.24, POT - 0.24, 0.04, u, 0.57, v, SOIL, 36));
  for (const [u, v] of POTS) hedge.push(tinted(new THREE.SphereGeometry(POT - 0.3, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.17, 1).translate(u, 0.56, v), BOX_HEDGE));
  PERGOLAS.forEach((at) => addPergola(solid, at));
  for (const [from, to, v, wide, tall] of HEDGES) hedge.push(tinted(new THREE.BoxGeometry(to - from, tall, wide, 1, 1, 1).translate((from + to) / 2, tall / 2, v), tall > 1 ? TALL_HEDGE : BOX_HEDGE));
  solid.push(raised([...KERB, ...[...KERB].reverse().map(([u, v]): Point => [u, v + 0.42])], 0, 0.46, CONCRETE));
  solid.push(box(6.8, 0.8, 0.4, 0, 0.4, -17.2, CONCRETE), box(7, 0.1, 0.56, 0, 0.85, -17.2, "#b5b1a6"));
  for (const u of PORTALS) solid.push(box(6.8, 2.3, 2.6, u, 1.15, -20.3, "#a9a69c"), box(5.4, 1.85, 0.1, u, 0.93, -21.62, "#111315"), box(5.4, 0.12, 0.14, u, 1.9, -21.64, "#d8b32a"));
  for (const key of ["solid", "glass"] as const) for (const shape of local[key]) into[key].push(shape.rotateY(GARDEN_TURN).translate(GARDEN[0], 0, GARDEN[1]));

  const root = new THREE.Group();
  root.position.set(GARDEN[0], 0, GARDEN[1]);
  root.rotation.y = GARDEN_TURN;
  scene.add(root);
  const hedges = new THREE.Mesh(mergeGeometries(hedge), hedgeMaterial(weathering));
  hedges.castShadow = hedges.receiveShadow = true;
  root.add(hedges);

  // Full bloom from June to October; a few late flowers hang on through winter.
  const { leaves, autumn } = season(date);
  const blooming = 2 + 4 * leaves * (1 - autumn * 0.4);
  const random = seeded(19);
  const flowers: { at: THREE.Vector3; size: number; color: string }[] = [];
  for (const { u, v, height, bed } of ROSES) {
    for (let k = blooming + random(); k >= 1; k--) {
      const turn = random() * 6.3;
      flowers.push({ at: new THREE.Vector3(u + Math.cos(turn) * 0.34 * random(), height * (0.74 + random() * 0.3), v + Math.sin(turn) * 0.34 * random()), size: 0.055 + random() * 0.035, color: BLOOMS[bed][random() < 0.7 ? 0 : 1] });
    }
  }
  POTS.forEach(([u, v]) => {
    for (let k = 0; k < 110 + 50 * leaves; k++) {
      const [turn, away] = [random() * 6.3, Math.sqrt(random()) * (POT - 0.3)];
      flowers.push({ at: new THREE.Vector3(u + Math.cos(turn) * away, 0.58 + random() * 0.06 + 0.25 * Math.sqrt(Math.max(0, 1 - (away / (POT - 0.3)) ** 2)), v + Math.sin(turn) * away), size: 0.07 + random() * 0.05, color: PETUNIAS[Math.floor(random() * 4)] });
    }
  });
  const petals = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), weathered(new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true }), weathering, 0.4, "props"), flowers.length);
  const dummy = new THREE.Object3D();
  flowers.forEach(({ at, size, color }, i) => {
    dummy.position.copy(at);
    dummy.scale.set(size, size * 0.8, size);
    dummy.rotation.set(random() * 3, random() * 3, 0);
    dummy.updateMatrix();
    petals.setMatrixAt(i, dummy.matrix);
    petals.setColorAt(i, new THREE.Color(color));
  });
  petals.receiveShadow = true;
  petals.computeBoundingSphere();
  root.add(petals);
}
