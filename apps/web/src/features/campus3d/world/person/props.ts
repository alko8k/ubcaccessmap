import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mix } from "../math.ts";

type Point = [x: number, y: number, z: number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent?: THREE.Object3D) {
  const made = new THREE.Mesh(geometry, material);
  made.castShadow = true;
  parent?.add(made);
  return made;
}

function rod(from: Point, to: Point, radius: number, end = radius) {
  const [a, b] = [V(...from), V(...to)];
  const way = b.clone().sub(a);
  const geometry = new THREE.CylinderGeometry(end, radius, way.length(), 10);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.normalize()));
  return geometry.translate(...a.add(b).multiplyScalar(0.5).toArray());
}

const tube = (points: Point[], radius: number, steps = 40) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p)), false, "catmullrom", 0.35), steps, radius, 10);

/** A box with soft edges: a sphere pushed out into the corners. */
function pad(width: number, height: number, depth: number, square = 0.3) {
  const geometry = new THREE.SphereGeometry(1, 36, 22);
  const at = geometry.getAttribute("position");
  const out = (v: number) => Math.sign(v) * Math.abs(v) ** square;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, (out(at.getX(i)) * width) / 2, (out(at.getY(i)) * height) / 2, (out(at.getZ(i)) * depth) / 2);
  geometry.computeVertexNormals();
  return geometry;
}

const WHEEL = 0.305;
const CAMBER = 0.06;

/** A rigid-frame manual chair with cambered wheels. */
export function makeChair(weave: THREE.Texture) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: "#1b2434", metalness: 0.55, roughness: 0.3 });
  const metal = new THREE.MeshStandardMaterial({ color: "#c9ced6", metalness: 0.9, roughness: 0.28 });
  const rubber = new THREE.MeshStandardMaterial({ color: "#1c1d20", roughness: 0.85 });
  const cloth = new THREE.MeshStandardMaterial({ color: "#23262d", roughness: 0.95, normalMap: weave });

  const frame: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    frame.push(
      tube([[s * 0.19, 0.93, -0.27], [s * 0.19, 0.7, -0.235], [s * 0.19, 0.49, -0.2]], 0.0125),
      tube([[s * 0.19, 0.465, -0.215], [s * 0.19, 0.468, 0.0], [s * 0.19, 0.475, 0.2], [s * 0.18, 0.42, 0.3], [s * 0.14, 0.2, 0.39], [s * 0.115, 0.115, 0.43]], 0.014, 60),
      rod([s * 0.19, 0.465, -0.05], [s * 0.19, 0.315, -0.055], 0.013),
      rod([s * 0.19, 0.44, 0.2], [s * 0.19, 0.17, 0.225], 0.013),
      rod([s * 0.19, 0.315, -0.055], [s * 0.19, 0.27, 0.215], 0.011),
      new THREE.BoxGeometry(0.03, 0.05, 0.035).translate(s * 0.19, 0.165, 0.228),
    );
  }
  frame.push(rod([-0.225, 0.315, -0.055], [0.225, 0.315, -0.055], 0.018), rod([-0.19, 0.87, -0.262], [0.19, 0.87, -0.262], 0.01), rod([-0.17, 0.4, 0.31], [0.17, 0.4, 0.31], 0.009));
  mesh(mergeGeometries(frame.map((g) => g.toNonIndexed())), paint, group);

  mesh(pad(0.39, 0.075, 0.43).translate(0, 0.51, 0.005), cloth, group);
  const back = new THREE.PlaneGeometry(0.39, 0.36, 16, 10);
  const at = back.getAttribute("position");
  for (let i = 0; i < at.count; i++) {
    const [x, y] = [at.getX(i), at.getY(i)];
    at.setXYZ(i, x, 0.74 + y, -0.238 - y * 0.12 - 0.035 * (1 - (x / 0.195) ** 2));
  }
  back.computeVertexNormals();
  const sling = mesh(back, cloth.clone(), group);
  (sling.material as THREE.Material).side = THREE.DoubleSide;
  // Side guards keep clothes off the wheels.
  for (const s of [-1, 1]) mesh(pad(0.008, 0.2, 0.3, 0.45).translate(s * 0.208, 0.565, -0.05), paint, group);
  // Footrest
  mesh(mergeGeometries([pad(0.25, 0.014, 0.13, 0.25).rotateX(-0.12).translate(0, 0.108, 0.465).toNonIndexed(), rod([-0.115, 0.115, 0.43], [0.115, 0.115, 0.43], 0.01).toNonIndexed()]), rubber, group);

  const casters = [-1, 1].map((s) => {
    const caster = new THREE.Group();
    caster.position.set(s * 0.19, 0.06, 0.2);
    group.add(caster);
    mesh(new THREE.TorusGeometry(0.046, 0.014, 10, 24).rotateY(Math.PI / 2), rubber, caster);
    mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 18).rotateZ(Math.PI / 2), metal, caster);
    mesh(mergeGeometries([-1, 1].map((k) => rod([k * 0.018, 0, 0], [k * 0.012, 0.085, 0.026], 0.005))), metal, group).position.copy(caster.position);
    return caster;
  });

  const spokes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const b = a + (i % 2 ? 0.75 : -0.75);
    const side = i % 4 < 2 ? 0.022 : -0.022;
    spokes.push(rod([side, Math.cos(b) * 0.022, Math.sin(b) * 0.022], [0, Math.cos(a) * 0.28, Math.sin(a) * 0.28], 0.0013));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    spokes.push(rod([0, Math.cos(a) * 0.275, Math.sin(a) * 0.275], [0.026, Math.cos(a) * 0.262, Math.sin(a) * 0.262], 0.003));
  }
  spokes.push(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 16).rotateZ(Math.PI / 2));
  const spokeSet = mergeGeometries(spokes);
  const wheels = [-1, 1].map((s) => {
    const hub = new THREE.Group();
    hub.position.set(s * 0.258, WHEEL, -0.055);
    hub.rotation.z = s * CAMBER;
    hub.scale.x = s;
    group.add(hub);
    const wheel = new THREE.Group();
    hub.add(wheel);
    mesh(new THREE.TorusGeometry(WHEEL - 0.012, 0.012, 10, 64).rotateY(Math.PI / 2), rubber, wheel);
    const rim = new THREE.CylinderGeometry(0.283, 0.283, 0.018, 64, 1, true).rotateZ(Math.PI / 2);
    mesh(rim, paint.clone(), wheel).material.side = THREE.DoubleSide;
    mesh(new THREE.TorusGeometry(0.262, 0.0095, 10, 64).rotateY(Math.PI / 2).translate(0.03, 0, 0), metal, wheel);
    mesh(spokeSet, metal, wheel);
    return wheel;
  });

  return {
    group,
    /** Where the pelvis, ankles and hands go. */
    seat: { y: 0.645, z: -0.045 },
    foot: V(0.075, 0.205, 0.43),
    tilt: 0.1,
    rim: (s: number, angle: number) => V(s * (0.29 + Math.cos(angle) * 0.262 * -CAMBER), WHEEL + Math.cos(angle) * 0.262, -0.055 + Math.sin(angle) * 0.262),
    roll(distance: number) {
      for (const wheel of wheels) wheel.rotation.x += distance / WHEEL;
      for (const caster of casters) caster.rotation.x += distance / 0.06;
    },
  };
}
export type Chair = ReturnType<typeof makeChair>;

/** A long white cane. Its origin is the grip and it points straight down. */
export function makeCane() {
  const cane = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: "#f6f6f4", roughness: 0.35 });
  const red = new THREE.MeshStandardMaterial({ color: "#c8261d", roughness: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: "#17181b", roughness: 0.8 });
  // The shaft is a metre long, so stretching it to the ground is a plain scale.
  const shaft = new THREE.Group();
  cane.add(shaft);
  mesh(rod([0, 0, 0], [0, -0.8, 0], 0.0072, 0.0064), white, shaft);
  mesh(rod([0, -0.8, 0], [0, -0.97, 0], 0.0066, 0.0062), red, shaft);
  mesh(rod([0, -0.96, 0], [0, -1, 0], 0.011, 0.012), white, shaft);
  mesh(rod([0, 0.13, 0], [0, -0.12, 0], 0.0125, 0.0115), black, cane);
  mesh(new THREE.SphereGeometry(0.0125, 12, 8).translate(0, 0.13, 0), black, cane);
  const loop = new THREE.TorusGeometry(0.035, 0.0022, 6, 24, Math.PI * 1.9).scale(0.6, 1.5, 1).translate(0, 0.17, 0);
  mesh(loop, black, cane);
  cane.userData.shaft = shaft;
  return cane;
}

/** Eight taut panels on ribs. The origin is the handle. */
export function makeUmbrella(color: string, tall: number) {
  const umbrella = new THREE.Group();
  const RADIUS = 0.6;
  const [rings, around] = [10, 64];
  const points: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rings; r++) {
    for (let a = 0; a <= around; a++) {
      const t = r / rings;
      // Between ribs the cloth pulls in and dips, which gives the scalloped edge.
      const sag = Math.sin(((a % 8) / 8) * Math.PI);
      const out = RADIUS * t * (1 - 0.075 * sag * t);
      const turn = (a / around) * Math.PI * 2;
      points.push(Math.sin(turn) * out, -0.215 * t ** 1.9 - 0.012 * sag * t, Math.cos(turn) * out);
      if (r < rings && a < around) {
        const i = r * (around + 1) + a;
        index.push(i, i + around + 1, i + 1, i + 1, i + around + 1, i + around + 2);
      }
    }
  }
  const cloth = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3)).setIndex(index);
  cloth.computeVertexNormals();
  const metal = new THREE.MeshStandardMaterial({ color: "#a9afb8", metalness: 0.85, roughness: 0.35 });
  const black = new THREE.MeshStandardMaterial({ color: "#1a1b1f", roughness: 0.65 });
  const canopy = new THREE.Group();
  canopy.position.y = tall;
  umbrella.add(canopy);
  mesh(cloth, new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide }), canopy);
  const ribs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const turn = (i / 8) * Math.PI * 2;
    const spot = (t: number, drop = 0.006): Point => [Math.sin(turn) * RADIUS * t, -0.215 * t ** 1.9 - drop, Math.cos(turn) * RADIUS * t];
    for (const [a, b] of [[0, 0.35], [0.35, 0.7], [0.7, 1]]) ribs.push(rod(spot(a), spot(b), 0.0022));
    ribs.push(rod([0, -0.26, 0], spot(0.5), 0.0018));
  }
  mesh(mergeGeometries(ribs), metal, canopy);
  mesh(mergeGeometries([rod([0, -0.02, 0], [0, tall + 0.045, 0], 0.0055)]), metal, umbrella);
  mesh(mergeGeometries([rod([0, 0.075, 0], [0, -0.085, 0], 0.0145, 0.0165), new THREE.SphereGeometry(0.0165, 14, 10).translate(0, -0.085, 0)].map((g) => g.toNonIndexed())), black, umbrella);
  umbrella.userData.open = (amount: number) => {
    const wide = mix(0.08, 1, amount);
    canopy.scale.set(wide, mix(2.6, 1, amount), wide);
  };
  umbrella.visible = false;
  return umbrella;
}
