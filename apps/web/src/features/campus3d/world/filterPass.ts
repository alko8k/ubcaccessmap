import * as THREE from "three";
import type { FilterName } from "../filters.ts";
import { NOISE } from "./glsl.ts";

/** Medals, names, and the route line are drawn on this layer, after the filter, so they stay readable. */
export const OVERLAY = 1;

const COMMON = `
uniform sampler2D uImage, uDepth;
uniform vec2 uGrid, uScreen, uRange;
uniform vec3 uTilt;
uniform float uTime, uEye;
varying vec2 vUv;
${NOISE}
const vec3 LUMA = vec3(0.299, 0.587, 0.114);
vec3 pick(vec2 uv) { return texture2D(uImage, uv).rgb; }
float light(vec2 uv) { return dot(pick(uv), LUMA); }
// Metres in front of the camera. The ground leaves no depth, so it's worked out as a flat plane.
float away(vec2 uv) {
  float d = uRange.x * uRange.y / (uRange.y - texture2D(uDepth, uv).x * (uRange.y - uRange.x));
  float fall = uTilt.x + dot(uTilt.yz, uv * 2.0 - 1.0);
  return fall < -1e-4 ? min(d, uEye / -fall) : d;
}
vec3 vivid(vec3 c, float amount) { return mix(vec3(dot(c, LUMA)), c, amount); }
// 0 to 1 threshold from a 4 by 4 ordered pattern
float bayer(vec2 cell) {
  vec2 a = mod(floor(cell), 2.0), b = mod(floor(cell * 0.5), 2.0);
  return (mod(2.0 * a.x + 3.0 * a.y, 4.0) * 4.0 + mod(2.0 * b.x + 3.0 * b.y, 4.0) + 0.5) / 16.0;
}
// 0 on the ground and in the grass, 1 on anything standing up from them
float raised(vec2 uv) { return smoothstep(0.12, 0.4, uEye + (uTilt.x + dot(uTilt.yz, uv * 2.0 - 1.0)) * away(uv)); }
// How sharply the depth folds here: outlines and corners, but not flat ground running into the distance
float crease(vec2 uv, vec2 gap) {
  float d = 1.0 / away(uv);
  float x = 1.0 / away(uv + vec2(gap.x, 0.0)) + 1.0 / away(uv - vec2(gap.x, 0.0)) - 2.0 * d;
  float y = 1.0 / away(uv + vec2(0.0, gap.y)) + 1.0 / away(uv - vec2(0.0, gap.y)) - 2.0 * d;
  return (abs(x) + abs(y)) / d * raised(uv);
}
float contrast(vec2 uv, vec2 gap) {
  vec2 x = vec2(gap.x, 0.0), y = vec2(0.0, gap.y);
  return length(vec2(light(uv + x) - light(uv - x), light(uv + y) - light(uv - y)));
}
`;

/** Each look sets \`c\` from \`uv\`. \`px\` is one screen pixel, sized as on an ordinary display. */
const LOOKS: Record<Exclude<FilterName, "none">, string> = {
  pixel: `
    uv = (floor(uv * uGrid) + 0.5) / uGrid;
    c = vivid(pick(uv), 1.18);
    c = floor(c * 15.0 + 0.5 + (bayer(uv * uGrid) - 0.5) * 0.3) / 15.0;
    c *= 1.0 - 0.5 * smoothstep(0.15, 0.4, crease(uv, 1.0 / uGrid));`,
  console: `
    uv = (floor(uv * uGrid) + 0.5) / uGrid;
    c = clamp((vivid(pick(uv), 1.35) - 0.5) * 1.12 + 0.52, 0.0, 1.0);
    c = floor(c * 4.0 + 0.5 + (bayer(uv * uGrid) - 0.5) * 0.7) / 4.0;`,
  handheld: `
    uv = (floor(uv * uGrid) + 0.5) / uGrid;
    float tone = clamp((light(uv) - 0.4) * 1.5 + 0.5, 0.0, 1.0);
    tone = clamp(floor(tone * 3.0 + bayer(uv * uGrid)), 0.0, 3.0) * step(crease(uv, 1.0 / uGrid), 0.35);
    c = tone < 0.5 ? vec3(0.06, 0.18, 0.1) : tone < 1.5 ? vec3(0.19, 0.38, 0.2) : tone < 2.5 ? vec3(0.49, 0.63, 0.22) : vec3(0.76, 0.84, 0.44);
    vec2 gap = abs(fract(vUv * uGrid) - 0.5);
    c *= 1.0 - 0.1 * smoothstep(0.36, 0.5, max(gap.x, gap.y));`,
  comic: `
    c = pick(uv);
    float l = dot(c, LUMA);
    float band = (floor(l * 5.0) + smoothstep(0.35, 0.65, fract(l * 5.0)) + 0.35) / 5.3;
    c = clamp(vivid(c * band / max(l, 0.03), 1.45), 0.0, 1.0);
    vec2 dots = mat2(0.707, -0.707, 0.707, 0.707) * uv / px / 5.0;
    float dotted = smoothstep(0.06, -0.06, length(fract(dots) - 0.5) - 0.52 * sqrt(clamp((0.42 - l) * 1.7, 0.0, 0.7)));
    c = mix(c, c * 0.55, dotted);
    float ink = max(smoothstep(0.03, 0.09, crease(uv, px * 1.3)), smoothstep(0.2, 0.42, contrast(uv, px * 1.1)) * smoothstep(130.0, 40.0, away(uv)) * (0.3 + 0.7 * raised(uv)));
    c = mix(c, vec3(0.05, 0.05, 0.08), ink * smoothstep(1100.0, 300.0, away(uv)));`,
  sketch: `
    vec2 at = uv / px;
    vec2 wobble = (vec2(noise(at * 0.035), noise(at * 0.035 + 40.0)) - 0.5) * 2.6 * px;
    float l = clamp((light(uv) - 0.5) * 1.15 + 0.6, 0.0, 1.0);
    float grain = noise(at * 0.9) * 0.6 + noise(at * 0.37 + 9.0) * 0.4;
    float shade = 0.0;
    #define HATCH(way, gap, from) shade = max(shade, smoothstep(0.62, 0.86, 1.0 - 2.0 * abs(fract(dot(at + wobble / px * 1.6, way) / gap) - 0.5) + (grain - 0.5) * 0.5) * smoothstep(from, from - 0.2, l));
    HATCH(vec2(0.707, 0.707), 5.0, 0.78)
    HATCH(vec2(0.819, -0.574), 5.5, 0.52)
    HATCH(vec2(0.17, 0.985), 4.5, 0.32)
    float line = max(smoothstep(0.015, 0.09, crease(uv + wobble, px * 1.2)), smoothstep(0.1, 0.34, contrast(uv + wobble, px)) * (0.3 + 0.5 * raised(uv))) * smoothstep(1300.0, 300.0, away(uv));
    vec3 paper = vec3(0.965, 0.95, 0.915) * (0.965 + 0.05 * grain);
    c = mix(paper, mix(vec3(0.2, 0.2, 0.23), pick(uv) * 0.6, 0.3), clamp(shade * 0.6 + line * 0.92 * (0.65 + 0.5 * grain), 0.0, 0.95));`,
  paint: `
    vec2 at = uv / px;
    uv += (vec2(fbm(at * 0.03), fbm(at * 0.03 + 30.0)) - 0.5) * 7.0 * px;
    vec3 best = vec3(0.0); float least = 1e3;
    // The calmest of four neighbouring squares, which flattens detail but keeps edges
    for (int k = 0; k < 4; k++) {
      vec2 way = vec2(k == 0 || k == 3 ? 1.0 : -1.0, k < 2 ? 1.0 : -1.0);
      vec3 mean = vec3(0.0), square = vec3(0.0);
      for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { vec3 s = pick(uv + way * vec2(float(i), float(j)) * px * 1.7); mean += s; square += s * s; }
      mean /= 16.0; float spread = dot(abs(square / 16.0 - mean * mean), vec3(1.0));
      if (spread < least) { least = spread; best = mean; }
    }
    float rough = noise(at * 0.55) * 0.5 + noise(at * 1.1 + 5.0) * 0.5;
    c = vivid(best, 1.45);
    c = mix(c, vec3(1.0, 0.985, 0.95), (0.04 + 0.2 * smoothstep(0.55, 0.85, fbm(at * 0.012 + 3.0))) * smoothstep(0.1, 0.8, dot(best, LUMA)));
    c *= 1.0 - 0.3 * smoothstep(0.05, 0.3, contrast(uv, px * 2.0)) - 0.09 * (rough - 0.5);
    c = pow(c, vec3(0.9));`,
  toy: `
    float blur = smoothstep(0.1, 0.42, abs(uv.y - 0.42)) * 9.0;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 20; i++) { float turn = float(i) * 2.399963; sum += pick(uv + vec2(cos(turn), sin(turn)) * sqrt((float(i) + 0.5) / 20.0) * blur * px); }
    c = clamp((vivid(sum / 20.0, 1.5) - 0.5) * 1.14 + 0.54, 0.0, 1.0);`,
  film: `
    c = pick(uv);
    float l = dot(c, LUMA);
    c = mix(c, vec3(l) * vec3(1.12, 0.96, 0.74) + vec3(0.05, 0.03, 0.0), 0.72);
    c = mix(vec3(0.1, 0.075, 0.06), vec3(0.98, 0.94, 0.84), clamp(c, 0.0, 1.0));
    float beat = floor(uTime * 10.0);
    c += (rnd(floor(uv / px / 1.4) + beat * 7.3) - 0.5) * 0.12;
    float scratch = rnd(vec2(floor(uTime * 3.0), 4.0));
    c += 0.13 * smoothstep(1.2, 0.0, abs(uv.x - scratch) / px.x) * step(0.55, rnd(vec2(floor(uTime * 3.0), 8.0))) * noise(vec2(uv.y * 14.0, beat));
    c *= 1.0 - 0.55 * smoothstep(0.35, 0.95, length((uv - 0.5) * vec2(1.05, 1.15)) * 1.2);`,
  neon: `
    vec3 base = pick(uv);
    float line = 0.0, glow = 0.0;
    line = max(smoothstep(0.02, 0.12, crease(uv, px)), smoothstep(0.12, 0.4, contrast(uv, px)) * (0.25 + 0.75 * raised(uv)));
    for (int i = 0; i < 12; i++) { float turn = float(i) * 2.399963; vec2 way = vec2(cos(turn), sin(turn)) * sqrt(float(i) + 1.0) * 1.9 * px; glow += smoothstep(0.04, 0.2, crease(uv + way, px)); }
    float deep = away(uv);
    vec3 tint = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.33, 0.67) + 0.55 + deep * 0.006 + uv.y * 0.45));
    tint = mix(tint, normalize(base + 0.02) * 1.3, 0.35);
    c = base * vec3(0.07, 0.07, 0.13) + vec3(0.015, 0.012, 0.04);
    c += tint * (line * 0.95 + glow / 12.0 * 0.5) * smoothstep(1500.0, 200.0, deep);`,
};

/** Rows of blocks across the short side of the screen, for the looks drawn in big pixels. */
const ROWS: Partial<Record<FilterName, number>> = { pixel: 230, console: 190, handheld: 150 };

/** Draws the scene plainly, or into a texture that one of the looks above then redraws. */
export function makeFilter(renderer: THREE.WebGLRenderer, still: boolean) {
  const uniforms = {
    uImage: { value: null as THREE.Texture | null },
    uDepth: { value: null as THREE.Texture | null },
    uGrid: { value: new THREE.Vector2() },
    uScreen: { value: new THREE.Vector2() },
    uRange: { value: new THREE.Vector2() },
    /** How steeply each view ray falls: at the middle of the screen, then per step right and up. */
    uTilt: { value: new THREE.Vector3() },
    uEye: { value: 0 },
    uTime: { value: 0 },
  };
  const screen = new THREE.Mesh(new THREE.BufferGeometry());
  screen.geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  screen.frustumCulled = false;
  const flat = new THREE.Camera();
  const materials = new Map<FilterName, THREE.ShaderMaterial>();
  const materialFor = (name: Exclude<FilterName, "none">) => {
    const known = materials.get(name);
    if (known) return known;
    const material = new THREE.ShaderMaterial({
      uniforms,
      depthFunc: THREE.AlwaysDepth,
      toneMapped: false,
      vertexShader: "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `${COMMON}
        void main() {
          vec2 uv = vUv, px = 1.0 / uScreen;
          vec3 c;
          ${LOOKS[name]}
          gl_FragColor = vec4(c, 1.0);
          gl_FragDepth = texture2D(uDepth, vUv).x;
        }`,
    });
    materials.set(name, material);
    return material;
  };

  let current: FilterName = "none";
  let target: THREE.WebGLRenderTarget | null = null;
  const size = new THREE.Vector2();
  const drop = () => {
    target?.depthTexture?.dispose();
    target?.dispose();
    target = null;
  };
  /** A target the size of the canvas, or of the pixel grid, remade only when that changes. */
  const fit = () => {
    renderer.getDrawingBufferSize(size);
    const rows = ROWS[current];
    // Whole screen pixels per block keep every block the same size.
    const block = rows ? Math.max(2, Math.round(Math.min(size.x, size.y) / rows)) : 1;
    const [w, h] = [Math.ceil(size.x / block), Math.ceil(size.y / block)];
    if (target?.width === w && target.height === h) return target;
    drop();
    target = new THREE.WebGLRenderTarget(w, h, { samples: rows ? 0 : 4, minFilter: THREE.LinearFilter, magFilter: rows ? THREE.NearestFilter : THREE.LinearFilter });
    target.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    // Tells three.js to tone map and encode this exactly as it would for the screen. The colour
    // space is set after the memory is, or the browser would encode the colours a second time.
    Object.assign(target, { isXRRenderTarget: true });
    renderer.initRenderTarget(target);
    target.texture.colorSpace = THREE.SRGBColorSpace;
    uniforms.uImage.value = target.texture;
    uniforms.uDepth.value = target.depthTexture;
    uniforms.uGrid.value.set(size.x / block, size.y / block);
    return target;
  };

  return {
    set(name: FilterName) {
      if (name === current) return;
      current = name;
      drop();
    },
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
      if (current === "none") {
        camera.layers.enable(OVERLAY);
        renderer.render(scene, camera);
        return;
      }
      const into = fit();
      camera.layers.set(0);
      renderer.setRenderTarget(into);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      uniforms.uScreen.value.copy(size).divideScalar(renderer.getPixelRatio());
      uniforms.uRange.value.set(camera.near, camera.far);
      const { elements: view } = camera.matrixWorld;
      const { elements: lens } = camera.projectionMatrix;
      const [right, up] = [view[1] / lens[0], view[5] / lens[5]];
      uniforms.uTilt.value.set(-view[9] + right * lens[8] + up * lens[9], right, up);
      uniforms.uEye.value = camera.position.y;
      uniforms.uTime.value = still ? 1 : time % 1000;
      screen.material = materialFor(current);
      renderer.render(screen, flat);
      const { shadowMap } = renderer;
      camera.layers.set(OVERLAY);
      renderer.autoClear = shadowMap.autoUpdate = false;
      renderer.render(scene, camera);
      renderer.autoClear = shadowMap.autoUpdate = true;
      camera.layers.set(0);
    },
    dispose() {
      drop();
      materials.forEach((material) => material.dispose());
      screen.geometry.dispose();
    },
  };
}
