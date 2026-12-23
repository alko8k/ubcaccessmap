import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SKINS, type Avatar } from "../../avatar.ts";

/** Built by apps/web/scripts/people. See public/campus-data/people/README.md for sources. */
const BASE = "/campus-data/people/";

export type Clip = { frames: number; stride: number; time: number; hip: number; data: string };
export type Rig = {
  /** Name, parent index, and rest position of each bone. Every bone rests unrotated. */
  bones: [name: string, parent: number, x: number, y: number, z: number][];
  tails: Record<string, [number, number, number]>;
  eyes: Record<string, [number, number, number][]>;
  joints: string[];
  clips: { walk: Clip; run: Clip };
  height: number;
  floor: number;
};
export type Parts = Record<string, THREE.BufferGeometry>;

/** Everything downloaded so far, so that changing one option fetches only that option. */
const pending = new Map<string, Promise<void>>();
const ready = new Map<string, unknown>();

function keep(file: string, load: () => Promise<unknown>) {
  let promise = pending.get(file);
  if (!promise) {
    promise = load().then((value) => void ready.set(file, value));
    pending.set(file, promise);
    promise.catch(() => pending.delete(file));
  }
  return promise;
}

async function get(file: string) {
  const response = await fetch(BASE + file);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response;
}

async function loadParts(file: string) {
  const { scene } = await new GLTFLoader().parseAsync(await (await get(file)).arrayBuffer(), BASE);
  const parts: Parts = {};
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry as THREE.BufferGeometry;
    // Positions arrive as 16-bit fractions of a box, but skinning needs plain metres.
    for (const name of ["position", "_cap", "_toque", "_sit"]) {
      const packed = geometry.getAttribute(name);
      if (!packed) continue;
      const metres = new THREE.BufferAttribute(new Float32Array(packed.count * 3), 3);
      for (let i = 0; i < packed.count; i++) metres.setXYZ(i, packed.getX(i), packed.getY(i), packed.getZ(i));
      geometry.setAttribute(name, metres.applyMatrix4(object.matrixWorld));
    }
    parts[object.name] = geometry;
  });
  return parts;
}

async function loadTexture(file: string) {
  const texture = await new THREE.TextureLoader().loadAsync(BASE + file);
  texture.flipY = false;
  texture.anisotropy = 4;
  if (!/(-n|knit|weave)\.webp$/.test(file)) texture.colorSpace = THREE.SRGBColorSpace;
  if (/^(sweater|knit|weave)/.test(file)) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

const fetchFile = (file: string) =>
  keep(file, () =>
    file.endsWith(".glb") ? loadParts(file) : file.endsWith(".webp") ? loadTexture(file) : get(file).then((r) => r.json()),
  );

/** Resolves once every file is here. Rejects if one can't be fetched; asking again retries it. */
export const fetchAll = (files: string[]) => Promise.all(files.map(fetchFile));
export const hasAll = (files: string[]) => files.every((file) => ready.has(file));

export const rig = (file: string) => ready.get(file) as Rig;
export const parts = (file: string) => ready.get(file) as Parts;
export const texture = (file: string) => ready.get(file) as THREE.Texture;

/** Which way a garment hides what is under it. Matches BIT in the build script. */
const BITS = { tee: 1, sweater: 2, jacket: 4, pants: 8, shorts: 16, skirt: 32, shoes: 64, hijab: 128, cap: 256, toque: 512, lap: 1024, none: 0 };

/** Drops the triangles that sit under the clothes being worn, so nothing pokes through. */
export function uncovered(geometry: THREE.BufferGeometry, avatar: Avatar) {
  const hide = geometry.getAttribute("_hide");
  const worn = BITS[avatar.topStyle] | BITS[avatar.bottoms] | BITS.shoes | BITS[avatar.headwear] | BITS[avatar.bottoms === "skirt" && avatar.moves === "wheelchair" ? "lap" : "none"];
  const result = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (!name.startsWith("_")) result.setAttribute(name, attribute);
  }
  const index = geometry.index!;
  if (!hide) return result.setIndex(index);
  const left: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!(hide.getX(a) & worn && hide.getX(b) & worn && hide.getX(c) & worn)) left.push(a, b, c);
  }
  return result.setIndex(left);
}

/** Every file one look needs, by role. */
export function filesFor(avatar: Avatar) {
  const { body, hair, headwear } = avatar;
  const tone = Math.max(0, SKINS.indexOf(avatar.skin as (typeof SKINS)[number]));
  const showHair = hair !== "none" && headwear !== "hijab";
  return {
    rig: `${body}-rig.json`,
    body: `${body}-body.glb`,
    head: `${body}-head-${avatar.face}.glb`,
    top: `${body}-${avatar.topStyle}.glb`,
    bottoms: `${body}-${avatar.bottoms}.glb`,
    ...(showHair && { hair: `${body}-hair-${hair}.glb`, hairMap: `hair-${hair}.webp` }),
    ...(headwear !== "none" && { headwear: `${body}-${headwear}.glb` }),
    ...(avatar.backpack && { pack: `${body}-pack-${avatar.topStyle}.glb` }),
    headMap: `${body}-head-${tone}.webp`,
    skinMap: `${body}-skin-${tone}.webp`,
    topMap: `${avatar.topStyle}.webp`,
    topNormal: `${avatar.topStyle}-n.webp`,
    ...(avatar.bottoms !== "skirt" && { bottomsMap: "pants.webp", bottomsNormal: "pants-n.webp" }),
    shoesMap: "shoes.webp",
    eyesMap: "eyes.webp",
    lashesMap: "lashes.webp",
    browsMap: `brows-${body}.webp`,
    weave: "weave.webp",
    knit: "knit.webp",
  };
}
export type Files = ReturnType<typeof filesFor>;


