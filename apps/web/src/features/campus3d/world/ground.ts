import * as THREE from "three";
import { oneSided, weathered, type Atmosphere } from "./atmosphere.ts";
import type { Campus } from "./campusData.ts";
import { areaGeometry, canvasTexture, groundLayer, stairGeometry, tiled } from "./geometry.ts";
import { bumped, NOISE } from "./glsl.ts";
import { seeded } from "./math.ts";

/** What ground.webp and shade.webp cover, in metres. */
const MAP = { x: -560, z: -540, width: 1240, height: 1300 };
const GRASS_BOX = 34;

function loadMap(file: string) {
  const texture = new THREE.TextureLoader().load(`/campus-data/${file}`);
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
}

/** Red is paving, green is road, blue is planting beds, and black is lawn. */
const SAMPLE = `
uniform sampler2D uSplat, uShade;
vec2 onMap(vec2 spot) { return (spot - vec2(${MAP.x.toFixed(1)}, ${MAP.z.toFixed(1)})) / vec2(${MAP.width.toFixed(1)}, ${MAP.height.toFixed(1)}); }
float isMapped(vec2 uv) { vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0)); return e.x * e.y; }
vec3 lawn(vec2 m) {
  float broad = fbm(m * 0.06), patchy = fbm(m * 0.7 + 4.0);
  vec3 c = mix(vec3(0.052, 0.094, 0.021), vec3(0.106, 0.142, 0.036), broad * 0.75 + patchy * 0.45);
  return mix(c, vec3(0.15, 0.135, 0.06), smoothstep(0.62, 0.85, patchy) * 0.3);
}
`;

const GROUND = `
{
  vec2 m = vSpot, uv = onMap(m);
  float mapped = isMapped(uv);
  vec3 s = texture2D(uSplat, uv).rgb * mapped;
  vec2 shade = texture2D(uShade, uv).rg * mapped;
  float px = max(fwidth(m.x), fwidth(m.y));
  float near = 1.0 - smoothstep(0.012, 0.07, px), mid = 1.0 - smoothstep(0.06, 0.4, px);
  float soft = clamp(px * 1.2, 0.05, 0.4), ragged = (noise(m * 5.0) - 0.5) * 0.16;
  float bed = smoothstep(0.5 - soft, 0.5 + soft, s.b + ragged);
  float pave = smoothstep(0.5 - soft, 0.5 + soft, s.r);
  float road = smoothstep(0.5 - soft, 0.5 + soft, s.g);

  float blades = noise(m * vec2(38.0, 31.0)) * 0.6 + noise(m * 90.0) * 0.4;
  vec3 c = lawn(m) * mix(1.0, 0.55 + blades * 0.95, near);
  gBump = blades * 0.018 * near; gRough = 0.96;

  float crumbs = noise(m * 17.0) * 0.5 + noise(m * 41.0) * 0.5;
  vec3 soil = mix(vec3(0.034, 0.023, 0.015), vec3(0.085, 0.058, 0.036), mix(0.5, crumbs, near));
  soil = mix(soil, vec3(0.035, 0.06, 0.02), smoothstep(0.45, 0.65, fbm(m * 0.8)) * 0.7);
  c = mix(c, soil, bed); gBump = mix(gBump, crumbs * 0.03 * near, bed);

  // Concrete pavers laid square to the campus grid, in a few greys
  vec2 g = mat2(0.4525, 0.8918, -0.8918, 0.4525) * m;
  float row = floor(g.y / 0.4); vec2 b = vec2(g.x / 0.6 + rnd(vec2(row, 1.0)), g.y / 0.4);
  vec2 e = abs(fract(b) - 0.5) * vec2(0.6, 0.4);
  float joint = max(smoothstep(0.292, 0.297, e.x), smoothstep(0.192, 0.197, e.y));
  float stone = rnd(floor(b));
  float grime = fbm(m * 0.23) * 0.6 + fbm(m * 1.7) * 0.4;
  vec3 slab = vec3(0.265, 0.26, 0.25) * (0.72 + grime * 0.5);
  slab *= mix(1.0, (0.8 + 0.4 * stone * stone + (noise(m * 60.0) - 0.5) * 0.16) * (1.0 - joint * 0.42), mid);
  c = mix(c, slab, pave); gRough = mix(gRough, 0.82, pave); gBump = mix(gBump, -joint * 0.006 * near + stone * 0.002 * near, pave);

  float grit = noise(m * 70.0) * 0.5 + noise(m * 140.0) * 0.5;
  vec3 tar = vec3(0.071, 0.072, 0.075) * (0.75 + fbm(m * 0.35) * 0.5) * mix(1.0, 0.7 + grit * 0.6, near);
  // Darker repair patches
  tar *= 1.0 - 0.16 * smoothstep(0.6, 0.62, noise(m * 0.16 + 30.0)) * mid;
  c = mix(c, tar, road); gRough = mix(gRough, 0.88, road); gBump = mix(gBump, grit * 0.004 * near, road);
  // Kerbs, where road meets paving
  float kerb = smoothstep(0.1, 0.24, s.g) * smoothstep(0.56, 0.42, s.g) * step(0.2, s.r + s.g);
  c = mix(c, vec3(0.36, 0.355, 0.34), kerb * 0.75 * mid);

  // Corners by walls and the ground under trees see less sky
  c *= 1.0 - 0.5 * smoothstep(0.02, 0.55, shade.r);
  c *= 1.0 - 0.42 * shade.g;
  float hollow = smoothstep(0.56, 0.7, fbm(m * 0.31 + 20.0) + (noise(m * 2.0) - 0.5) * 0.06);
  gPuddle = hollow * max(pave, road) * uWet;
  gSnow = 1.0 - max(pave * 0.55, road * 0.75) * (0.6 + 0.5 * fbm(m * 0.9));
  gWalk = max(pave, road);
  diffuseColor.rgb = c * (1.0 - gPuddle * 0.45);
}
`;

/** Real grass blades around the camera, only where the map says lawn. */
function addBlades(scene: THREE.Scene, { weathering }: Atmosphere, maps: Record<"uSplat" | "uShade", { value: THREE.Texture }>, still: boolean) {
  const random = seeded(5);
  const geometry = new THREE.InstancedBufferGeometry();
  const blade: number[] = [];
  for (let i = 0; i < 4; i++) {
    const turn = i * 1.7;
    const [x, z] = [Math.cos(i * 2.4) * 0.05, Math.sin(i * 2.4) * 0.05];
    const [dx, dz] = [Math.cos(turn) * 0.009, Math.sin(turn) * 0.009];
    const lean = 0.03 + i * 0.012;
    blade.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.sin(turn) * lean, 0.075 + i * 0.012, z + Math.cos(turn) * lean);
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(blade, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(blade.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const count = 52000;
  geometry.setAttribute("aSpot", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 3 }, random)), 3));
  geometry.instanceCount = count;
  const uEye = { value: new THREE.Vector3() };
  const uTime = { value: 0 };
  const material = weathered(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 }), weathering, 0.8, "blades", (shader) => {
    Object.assign(shader.uniforms, maps, { uEye, uTime });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec3 aSpot; uniform vec3 uEye; uniform float uTime; varying vec3 vTint;\n${NOISE}\n${SAMPLE}`)
      .replace(
        "#include <begin_vertex>",
        `const float BOX = ${GRASS_BOX.toFixed(1)};
        vec2 spot = mod(aSpot.xy * BOX - uEye.xz, BOX) - BOX * 0.5 + uEye.xz;
        vec2 uvMap = onMap(spot);
        vec3 s = textureLod(uSplat, uvMap, 0.0).rgb;
        float grows = step(max(s.r, max(s.g, s.b)), 0.3) * step(textureLod(uShade, uvMap, 0.0).r, 0.62) * isMapped(uvMap);
        grows *= smoothstep(BOX * 0.5, BOX * 0.3, distance(spot, uEye.xz)) * (0.65 + 0.7 * aSpot.z);
        float turn = aSpot.z * 40.0; mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        vec3 transformed = vec3(spin * position.xz * (0.8 + aSpot.z), position.y).xzy * vec3(1.0, grows, 1.0);
        transformed.xz += position.y * 0.35 * sin(uTime * 1.6 + spot.x * 0.4 + spot.y * 0.3);
        transformed.xz += spot;
        if (grows < 0.02) transformed = vec3(0.0, -50.0, 0.0);
        vTint = lawn(spot) * (0.85 + 0.9 * step(0.01, position.y)) * (0.8 + 0.4 * aSpot.z);`,
      );
    shader.fragmentShader = oneSided(shader.fragmentShader)
      .replace("#include <common>", "#include <common>\nvarying vec3 vTint;")
      .replace("#include <color_fragment>", "diffuseColor.rgb = vTint;");
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return (camera: THREE.Vector3, ahead: { x: number; z: number }, time: number) => {
    uEye.value.set(camera.x + ahead.x * GRASS_BOX * 0.36, 0, camera.z + ahead.z * GRASS_BOX * 0.36);
    uTime.value = still ? 0 : time;
    mesh.visible = camera.y < 12;
  };
}

export function addGround(scene: THREE.Scene, campus: Campus, atmosphere: Atmosphere, { touch, still }: { touch: boolean; still: boolean }) {
  const { weathering } = atmosphere;
  const maps = { uSplat: { value: loadMap("ground.webp") }, uShade: { value: loadMap("shade.webp") } };
  const material = weathered(new THREE.MeshStandardMaterial({ envMapIntensity: 0.8 }), weathering, 1, "ground", (shader) => {
    Object.assign(shader.uniforms, maps);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSpot;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vSpot; float gBump, gRough, gPuddle, gSnow, gWalk;\n${NOISE}\n${SAMPLE}`)
      .replace("#include <color_fragment>", GROUND)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gRough;")
      .replace("uSnow * uSnowTake *", "uSnow * gSnow *")
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nif (gWalk < 0.5) roughnessFactor = gRough;")
      .replace("#include <normal_fragment_maps>", `gBump *= (1.0 - gPuddle) * (1.0 - uSnow * 0.7);\n${bumped("gBump")}\nroughnessFactor = mix(roughnessFactor, 0.04, gPuddle);`);
  });
  const base = new THREE.PlaneGeometry(5000, 5000).rotateX(-Math.PI / 2);
  scene.add(groundLayer(base, material, 0));

  const lay = (geometry: THREE.BufferGeometry, options: THREE.MeshStandardMaterialParameters, snow: number, order: number) =>
    scene.add(groundLayer(geometry, weathered(new THREE.MeshStandardMaterial(options), weathering, snow, "layer"), order));
  const random = seeded(8);
  const turf = tiled(
    canvasTexture(256, 256, (g) => {
      g.fillStyle = "#3e6130";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = `hsl(${98 + random() * 16} 32% ${20 + random() * 15}%)`;
        g.fillRect(random() * 256, random() * 256, 1.5, 3);
      }
    }),
    0.45,
    0.45,
  );
  const stripes = tiled(
    canvasTexture(64, 64, (g) => {
      g.fillStyle = "#a09e97";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#77746d";
      g.fillRect(0, 0, 64, 12);
      g.fillStyle = "#b3b1aa";
      g.fillRect(0, 12, 64, 6);
    }),
    0.5,
    2.6,
  );
  lay(areaGeometry(campus.areas, "pitch"), { map: turf, roughness: 0.95 }, 0.95, 1);
  lay(areaGeometry(campus.areas, "water"), { color: "#1d3a40", roughness: 0.06, metalness: 0.1 }, 0, 2);
  lay(stairGeometry(campus.paths.filter((path) => path.k === "steps" && !path.area)), { map: stripes, roughness: 0.9 }, 0.4, 3);

  const blades = touch ? null : addBlades(scene, atmosphere, maps, still);
  return {
    update: (camera: THREE.Vector3, ahead: { x: number; z: number }, time: number) => blades?.(camera, ahead, time),
    dispose: () => Object.values(maps).forEach((map) => map.value.dispose()),
  };
}
