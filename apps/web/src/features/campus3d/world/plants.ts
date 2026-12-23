import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { oneSided, weathered, type Atmosphere } from "./atmosphere.ts";
import type { Campus, Tree } from "./campusData.ts";
import { seeded, smooth } from "./math.ts";

const UP = new THREE.Vector3(0, 1, 0);
/** Block size for drawing, and how close a block must be to get the detailed trees. */
const BLOCK = 80;
const CLOSE = { touch: 55, desk: 105 };

/** How leafy campus is: bare in winter, blossom-green in spring, orange in fall. Months count from 0. */
export function season(date: Date) {
  const at = date.getMonth() + date.getDate() / 31;
  const leaves = at < 6 ? smooth(3, 4.6, at) : 1 - smooth(10.2, 11.1, at);
  const autumn = at < 6 ? 0 : smooth(8.8, 9.9, at);
  return { leaves, autumn };
}

/** Bark ribbon around a limb, thinner at the far end. */
function limb(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, sides: number) {
  const along = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(r1, r0, along.length(), sides, 1, true);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize()));
  const middle = from.clone().add(to).multiplyScalar(0.5);
  return geometry.translate(middle.x, middle.y, middle.z);
}

/** A flat card for a spray of leaves or twigs. Normals point out from `heart`, so the crown shades as one mass. */
function card(at: THREE.Vector3, facing: THREE.Euler, width: number, height: number, heart: THREE.Vector3, hang = 0) {
  const geometry = new THREE.PlaneGeometry(width, height).translate(0, height * (0.5 - hang), 0).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(facing)).translate(at.x, at.y, at.z);
  const { position, normal } = geometry.attributes;
  const way = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    way.fromBufferAttribute(position, i).sub(heart).normalize();
    normal.setXYZ(i, way.x, way.y, way.z);
  }
  return geometry;
}

type Shape = { wood: THREE.BufferGeometry; crown: THREE.BufferGeometry };

/** Broadleaf tree, 1 m tall with a crown about 1 m across; instances stretch it to size. */
function broadleaf(random: () => number, detailed: boolean, bare: boolean): Shape {
  const wood: THREE.BufferGeometry[] = [];
  const cards: THREE.BufferGeometry[] = [];
  const heart = new THREE.Vector3(0, 0.62, 0);
  const grow = (from: THREE.Vector3, way: THREE.Vector3, length: number, radius: number, level: number) => {
    const to = from.clone().addScaledVector(way, length);
    if (detailed || level < 2) wood.push(limb(from, to, radius, radius * 0.62, level === 0 ? 8 : level === 1 ? 5 : 3));
    const last = detailed ? 3 : 2;
    if (level >= last - 1) {
      const size = detailed ? 0.25 : 0.42;
      const spot = level === last ? to : from.clone().lerp(to, 0.4 + random() * 0.5);
      cards.push(card(spot, new THREE.Euler((random() - 0.5) * 1.3, random() * 6.3, (random() - 0.5) * 1.3), size, size, heart, 0.35));
    }
    if (level >= last) return;
    const forks = level === 0 ? 5 : 3;
    for (let i = 0; i < forks; i++) {
      const turn = (i / forks) * Math.PI * 2 + random() * 1.2;
      const spread = level === 0 ? 0.55 + random() * 0.35 : 0.5 + random() * 0.4;
      const next = way.clone().multiplyScalar(1 - spread * 0.45).add(new THREE.Vector3(Math.cos(turn) * spread, (level ? 0.12 : 0.3) + random() * 0.45, Math.sin(turn) * spread)).normalize();
      grow(to.clone().addScaledVector(way, -length * random() * (level === 0 ? 0.42 : 0.3)), next, length * (0.72 + random() * 0.2), radius * 0.5, level + 1);
    }
    if (level === 0) grow(to, new THREE.Vector3((random() - 0.5) * 0.3, 1, (random() - 0.5) * 0.3).normalize(), length * 0.9, radius * 0.6, 1);
  };
  grow(new THREE.Vector3(), UP.clone(), 0.27, 0.022, 0);
  const crown = mergeGeometries(cards);
  // Light passes through bare twigs, so the far side of the crown isn't in shade.
  if (bare) for (let i = 0; i < crown.attributes.normal.count; i++) crown.attributes.normal.setXYZ(i, 0, 1, 0);
  return { wood: mergeGeometries(wood), crown };
}

/** Cedar, fir, or pine: rings of drooping boughs around a straight trunk. */
function conifer(random: () => number, detailed: boolean): Shape {
  const cards: THREE.BufferGeometry[] = [];
  const rings = detailed ? 13 : 6;
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const y = 0.17 + t * 0.75;
    const reach = (0.5 * (1 - t) ** 0.8 + 0.045) * (0.88 + random() * 0.24);
    const around = Math.max(3, Math.round((detailed ? 8 : 5) * (1 - t * 0.55)));
    for (let k = 0; k < around; k++) {
      const turn = (k / around) * Math.PI * 2 + i * 1.1 + random() * 0.5;
      const width = reach * (detailed ? 0.95 : 1.5);
      // Lay the card outwards, droop it, and roll it so it's never edge-on from the side.
      const geometry = new THREE.PlaneGeometry(width, reach * 1.08).translate(0, reach * 0.54, 0);
      geometry.rotateY((random() - 0.5) * 1.5);
      geometry.rotateX(Math.PI / 2 + 0.3 + random() * 0.22 - t * 0.45);
      geometry.rotateY(turn).translate(0, y, 0);
      const { position, normal } = geometry.attributes;
      for (let v = 0; v < position.count; v++) {
        const [x, z] = [position.getX(v), position.getZ(v)];
        const length = Math.hypot(x, z, 0.12);
        normal.setXYZ(v, (x / length) * 0.8, 0.6, (z / length) * 0.8);
      }
      cards.push(geometry);
    }
  }
  const heart = new THREE.Vector3(0, 0.5, 0);
  for (let i = 0; i < 2; i++) cards.push(card(new THREE.Vector3(0, 0.84, 0), new THREE.Euler(0, i * 1.57, 0), 0.05, 0.16, heart));
  return { wood: limb(new THREE.Vector3(), new THREE.Vector3(0, 0.95, 0), 0.016, 0.002, detailed ? 7 : 4), crown: mergeGeometries(cards) };
}

/** A canvas drawing whose clear pixels are mid-grey, so small sizes don't get dark edges. */
function cutout(size: number, draw: (g: CanvasRenderingContext2D) => void) {
  const g = document.createElement("canvas").getContext("2d")!;
  g.canvas.width = g.canvas.height = size;
  draw(g);
  const image = g.getImageData(0, 0, size, size);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 40) data.fill(120, i, i + 3);
  const texture = new THREE.DataTexture(data, size, size);
  texture.flipY = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Pale grey art, coloured per tree by the instance colour. */
function foliage(kind: "bough" | "leaves" | "twigs") {
  const random = seeded(kind.length);
  return cutout(512, (g) => {
    g.lineCap = "round";
    const stroke = (x0: number, y0: number, x1: number, y1: number, width: number, shade: number) => {
      g.strokeStyle = `rgb(${shade},${shade},${shade})`;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
    if (kind === "bough") {
      // Side shoots off a central stem, each fringed with needles, with gaps between them
      for (let i = 0; i < 19; i++) {
        const y = 490 - i * 25;
        const reach = Math.sin(Math.min(1, (i + 4) / 13) * Math.PI * 0.6) * (1 - i / 21) * 270;
        for (const side of [-1, 1]) {
          const [x1, y1] = [256 + side * reach * (0.75 + random() * 0.35), y - reach * (0.4 + random() * 0.2)];
          for (let k = 0; k < 46; k++) {
            const t = random();
            const [x, yy] = [256 + (x1 - 256) * t, y + (y1 - y) * t];
            const lean = random() > 0.5 ? 1 : -1;
            stroke(x, yy, x + side * (8 + random() * 14), yy + lean * (7 + random() * 13), 2.6, 80 + (1 - t) * 20 + random() * 130);
          }
          stroke(256, y, x1, y1, 3, 80);
        }
      }
      stroke(256, 512, 256, 26, 7, 70);
    } else if (kind === "leaves") {
      for (let i = 0; i < 760; i++) {
        const turn = random() * 6.3;
        const away = Math.sqrt(random()) * 226;
        const shade = 95 + random() * 160;
        g.fillStyle = `rgb(${shade},${shade},${shade * 0.94})`;
        g.beginPath();
        g.ellipse(256 + Math.cos(turn) * away, 256 + Math.sin(turn) * away, 9 + random() * 10, 5 + random() * 5, random() * 3, 0, 7);
        g.fill();
      }
    } else {
      const twig = (x: number, y: number, turn: number, length: number, width: number) => {
        const [x1, y1] = [x + Math.sin(turn) * length, y - Math.cos(turn) * length];
        stroke(x, y, x1, y1, width, 130 + random() * 70);
        if (length < 26) return;
        for (const bend of [-0.5, 0.45]) {
          const t = 0.55 + random() * 0.45;
          twig(x + (x1 - x) * t, y + (y1 - y) * t, turn + bend + (random() - 0.5) * 0.5, length * (0.68 + random() * 0.16), Math.max(2.6, width * 0.72));
        }
      };
      for (const start of [-1, -0.35, 0.3, 0.95]) twig(256, 440, start, 118, 6);
    }
  });
}

const GREENS = ["#3f5c26", "#4b6b2a", "#557431", "#3c5a2c", "#657f38"];
const FALL = ["#b0651d", "#c48a27", "#8f3b1c", "#a8742a", "#ccA13c"];
const FIRS = ["#2f3f22", "#384826", "#2a3a22", "#414e28", "#344327"];

export function addPlants(scene: THREE.Scene, campus: Campus, { weathering }: Atmosphere, touch: boolean, date = new Date()) {
  const random = seeded(33);
  const { leaves, autumn } = season(date);
  const bare = leaves < 0.35;
  const bark = weathered(new THREE.MeshStandardMaterial({ color: "#5d5145", roughness: 0.95 }), weathering, 0.5, "bark", (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <alphatest_fragment>", "float hides = (1.0 - smoothstep(5.0, 7.0, vViewPosition.z)) * (1.0 - smoothstep(1.2, 2.6, length(vViewPosition.xy)));\nif (hides > fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584))))) discard;");
  });
  const cards = (map: THREE.Texture, snow: number) => {
    const material = weathered(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 1, alphaTest: 0.48 }), weathering, snow, "cards", (shader) => {
      shader.fragmentShader = oneSided(shader.fragmentShader)
        // Leaves right in front of the camera fade away, so trees never block the view.
        .replace("#include <alphatest_fragment>", "float hides = (1.0 - smoothstep(6.0, 7.5, vViewPosition.z)) * (1.0 - smoothstep(1.6, 3.2, length(vViewPosition.xy)));\ndiffuseColor.a *= smoothstep(1.0, 3.0, length(vViewPosition)) * (1.0 - hides);\n#include <alphatest_fragment>");
    });
    return material;
  };
  const needles = cards(foliage("bough"), 0.75);
  const crowns = cards(foliage(bare ? "twigs" : "leaves"), bare ? 0.45 : 0.7);
  const shapes = [0, 1].map((evergreen) =>
    Array.from({ length: 3 }, (_, i) => [true, false].map((detailed) => (evergreen ? conifer(seeded(50 + i), detailed) : broadleaf(seeded(80 + i), detailed, bare)))),
  );

  const palette = (tree: Tree) => {
    if (tree.conifer) return new THREE.Color(FIRS[Math.floor(random() * FIRS.length)]).multiplyScalar(2.8);
    if (bare) return new THREE.Color("#6b5f54").lerp(new THREE.Color("#4d443c"), random());
    const pick = Math.floor(random() * GREENS.length);
    return new THREE.Color(GREENS[pick]).lerp(new THREE.Color(FALL[pick]), autumn * (0.55 + random() * 0.45)).multiplyScalar(2.8);
  };

  const blocks = new Map<string, Tree[]>();
  for (const tree of campus.trees) {
    const key = `${tree.conifer ? 1 : 0}|${Math.floor(tree.x / BLOCK)}|${Math.floor(tree.z / BLOCK)}`;
    blocks.set(key, [...(blocks.get(key) ?? []), tree]);
  }
  const dummy = new THREE.Object3D();
  const drawn = [...blocks.values()].map((trees, order) => {
    const evergreen = trees[0].conifer ? 1 : 0;
    const x = trees.reduce((sum, tree) => sum + tree.x, 0) / trees.length;
    const z = trees.reduce((sum, tree) => sum + tree.z, 0) / trees.length;
    const matrices = trees.map((tree) => {
      dummy.position.set(tree.x, -0.05, tree.z);
      dummy.rotation.y = random() * 6.3;
      const wide = tree.radius * 2 * (evergreen ? 1 : 1.05);
      dummy.scale.set(wide, tree.height, wide);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    });
    const colors = trees.map(palette);
    const levels = shapes[evergreen][order % 3].map((shape, far) => {
      const group = new THREE.Group();
      for (const [geometry, material] of [[shape.wood, bark], [shape.crown, evergreen ? needles : crowns]] as const) {
        const batch = new THREE.InstancedMesh(geometry, material, trees.length);
        matrices.forEach((matrix, i) => batch.setMatrixAt(i, matrix));
        if (material !== bark) colors.forEach((value, i) => batch.setColorAt(i, value));
        batch.castShadow = !far;
        batch.receiveShadow = !far && material === bark;
        batch.computeBoundingSphere();
        group.add(batch);
      }
      scene.add(group);
      return group;
    });
    return { x, z, levels };
  });

  /* Shrubs in the planting beds, at their scanned heights. */
  const heart = new THREE.Vector3(0, 0.2, 0);
  const leafCards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4;
    const away = i ? 0.24 : 0;
    leafCards.push(card(new THREE.Vector3(Math.cos(turn) * away, 0.42 + (i % 3) * 0.12, Math.sin(turn) * away), new THREE.Euler((i % 2 ? 0.5 : -0.5) * 0.9, turn + 0.6, 0), 0.85, 0.72, heart, 0.5));
  }
  const bush = mergeGeometries(leafCards);
  const shrubLeaves = cards(foliage("leaves"), 0.85);
  const patches = new Map<string, Campus["shrubs"]>();
  for (const shrub of campus.shrubs) {
    const key = `${Math.floor(shrub[0] / BLOCK)}|${Math.floor(shrub[1] / BLOCK)}`;
    patches.set(key, [...(patches.get(key) ?? []), shrub]);
  }
  const bushes = [...patches.values()].map((list) => {
    const batch = new THREE.InstancedMesh(bush, shrubLeaves, list.length);
    list.forEach(([x, z, height], i) => {
      dummy.position.set(x, -0.08, z);
      dummy.rotation.y = random() * 6.3;
      const wide = Math.max(1.3, height * 1.25) * (0.85 + random() * 0.4);
      dummy.scale.set(wide, height * 1.05, wide);
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
      batch.setColorAt(i, new THREE.Color(GREENS[Math.floor(random() * GREENS.length)]).lerp(new THREE.Color("#4a3226"), random() ** 3 * 0.8).multiplyScalar(1.7));
    });
    batch.castShadow = !touch;
    batch.receiveShadow = true;
    batch.computeBoundingSphere();
    scene.add(batch);
    return batch;
  });

  const close = touch ? CLOSE.touch : CLOSE.desk;
  return (camera: THREE.Vector3) => {
    for (const { x, z, levels } of drawn) {
      const away = Math.hypot(x - camera.x, z - camera.z);
      levels[0].visible = away < close;
      levels[1].visible = away >= close;
    }
    for (const batch of bushes) batch.visible = batch.boundingSphere!.center.distanceTo(camera) < (touch ? 130 : 260);
  };
}
