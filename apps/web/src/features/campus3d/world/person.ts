import * as THREE from "three";
import type { Avatar } from "../avatar.ts";
import { fetchAll, filesFor, hasAll, parts, rig, texture, uncovered, type Files } from "./person/assets.ts";
import { makeBody, type Motion } from "./person/body.ts";
import { makeCane, makeChair, makeUmbrella } from "./person/props.ts";

export type { Motion };

/** The last look that was fully loaded. It stands in while the next one downloads. */
let shown: Avatar | null = null;

/**
 * A realistic person facing +z with their feet at the origin. Returns at once and
 * appears when the files for the look are here. Rebuild it to change the look.
 */
export function makePerson(avatar: Avatar) {
  const group = new THREE.Group();
  let current: ReturnType<typeof dress> | null = null;
  let gone = false;

  const wear = (look: Avatar) => {
    const next = dress(look, filesFor(look));
    current?.dispose();
    current = next;
    group.add(next.group);
    shown = look;
  };
  const files = Object.values(filesFor(avatar));
  function load(wait: number) {
    fetchAll(files).then(
      () => gone || wear(avatar),
      () => setTimeout(() => gone || load(Math.min(wait * 2, 30_000)), wait),
    );
  }
  if (hasAll(files)) wear(avatar);
  else {
    if (shown) wear({ ...shown, moves: avatar.moves });
    load(2000);
  }

  return {
    group,
    update(dt: number, motion: Motion) {
      current?.update(dt, motion);
    },
    dispose() {
      gone = true;
      group.removeFromParent();
      current?.dispose();
    },
  };
}

export type Person = ReturnType<typeof makePerson>;

/** Dyed hair and brows look best a little darker than the swatch. */
const shade = (color: string, amount: number) => new THREE.Color(color).multiplyScalar(amount);

function dress(avatar: Avatar, files: Files) {
  const group = new THREE.Group();
  const frame = rig(files.rig);
  const seated = avatar.moves === "wheelchair";
  const map = (file?: string) => (file ? texture(file) : null);
  const weave = tiled(files.weave, 6);

  const chair = seated ? makeChair(weave) : null;
  const cane = avatar.moves === "cane" ? makeCane() : null;
  const umbrella = makeUmbrella(avatar.headwearColor === avatar.top ? "#ffc82e" : avatar.headwearColor, seated ? 1.1 : 0.9);
  if (chair) {
    // The chair carries its own umbrella, which leaves both hands for the wheels.
    umbrella.position.set(-0.19, 0.78, -0.25);
    umbrella.rotation.set(0.12, 0, -0.1);
    group.add(chair.group);
  }
  if (cane) group.add(cane);
  group.add(umbrella);

  const body = makeBody(frame, avatar, { chair, cane, umbrella });
  const person = new THREE.Group();
  person.position.y = seated ? 0 : -frame.floor;
  // Props are placed in the same space as the skeleton.
  if (cane) person.add(cane);
  if (!seated) person.add(umbrella);
  person.add(body.root);
  group.add(person);

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true) => {
    const mesh = new THREE.SkinnedMesh(uncovered(geometry, avatar), material);
    mesh.castShadow = shadow;
    mesh.frustumCulled = false;
    mesh.bind(body.skeleton, new THREE.Matrix4());
    person.add(mesh);
    return mesh;
  };
  const skin = (file: string) =>
    new THREE.MeshStandardMaterial({ map: map(file), roughness: 0.62 });
  const cloth = (options: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide, ...options });

  const base = parts(files.body);
  add(base.skin, skin(files.skinMap));
  add(base.shoes, cloth({ map: map(files.shoesMap), roughness: 0.7, vertexColors: true }));

  const head = parts(files.head);
  add(head.head, skin(files.headMap));
  add(head.eyes, new THREE.MeshStandardMaterial({ map: map(files.eyesMap), roughness: 0.08, vertexColors: true }), false);
  const strands = { transparent: true, depthWrite: false, roughness: 0.9, side: THREE.DoubleSide };
  add(head.lashes, new THREE.MeshStandardMaterial({ ...strands, map: map(files.lashesMap), color: "#0d0907" }), false);
  add(head.brows, new THREE.MeshStandardMaterial({ ...strands, map: map(files.browsMap), color: shade(avatar.hairColor, 0.45), polygonOffset: true, polygonOffsetFactor: -2 }), false);
  if (avatar.glasses) add(head.glasses, new THREE.MeshStandardMaterial({ color: "#16181f", roughness: 0.25, side: THREE.DoubleSide }));

  if (files.hair) {
    const { hair } = parts(files.hair);
    const mesh = add(hair, new THREE.MeshStandardMaterial({ map: map(files.hairMap), bumpMap: map(files.hairMap), bumpScale: 3, color: shade(avatar.hairColor, 1.5), roughness: 0.62, side: THREE.DoubleSide, alphaTest: 0.45 }));
    const pressed = hair.getAttribute(`_${avatar.headwear}`);
    if (pressed) mesh.geometry.setAttribute("position", pressed);
  }
  if (files.headwear) {
    const knit = avatar.headwear === "toque";
    add(parts(files.headwear).headwear, cloth({ color: avatar.headwearColor, vertexColors: true, normalMap: knit ? tiled(files.knit, 22, 5) : null }));
  }

  const topMap = cloth({ map: map(files.topMap), normalMap: map(files.topNormal), color: avatar.top });
  const top = parts(files.top);
  add(top.top, topMap);
  if (top.inner) add(top.inner, cloth({ color: "#e4e2dc", vertexColors: true }));
  const { bottoms } = parts(files.bottoms);
  const legwear = add(bottoms, cloth({ map: map(files.bottomsMap), normalMap: files.bottomsNormal ? map(files.bottomsNormal) : weave, color: avatar.bottomsColor, vertexColors: avatar.bottoms === "skirt" }));
  const lap = bottoms.getAttribute("_sit");
  if (seated && lap) {
    // A skirt settles on the lap in a chair.
    legwear.geometry.setAttribute("position", lap).deleteAttribute("normal").computeVertexNormals();
  }

  if (files.pack) {
    const { pack, straps } = parts(files.pack);
    const canvas = cloth({ color: avatar.backpackColor, vertexColors: true });
    if (chair) {
      // Hung on the back of the chair, as most people carry it.
      const hung = new THREE.Mesh(pack, canvas);
      pack.computeBoundingBox();
      const { max } = pack.boundingBox!;
      hung.position.set(0, 0.93 - max.y, -0.285 - max.z);
      hung.castShadow = true;
      group.add(hung);
    } else {
      add(pack, canvas);
      add(straps, cloth({ color: shade(avatar.backpackColor, 0.55), vertexColors: true }));
    }
  }

  return {
    group,
    update: body.update,
    dispose() {
      group.removeFromParent();
      body.skeleton.dispose();
      group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      });
    },
  };
}

const tiles = new Map<string, THREE.Texture>();
/** A repeating copy of a small fabric texture, shared by everything that uses that scale. */
function tiled(file: string, across: number, down = across) {
  const key = `${file} ${across} ${down}`;
  let copy = tiles.get(key);
  if (!copy) {
    copy = texture(file).clone();
    copy.repeat.set(across, down);
    tiles.set(key, copy);
  }
  return copy;
}
