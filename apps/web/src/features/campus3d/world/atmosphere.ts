import * as THREE from "three";
import type { Sky, Sun } from "../conditions.ts";
import { NOISE } from "./glsl.ts";
import { clamp, damp, mix, seeded, smooth } from "./math.ts";

const color = (value: string) => new THREE.Color(value);
const NIGHT = { top: color("#0a1330"), horizon: color("#26335a") };
const DAY = { top: color("#4480bd"), horizon: color("#cbdce8") };
const GOLD = { top: color("#4a639b"), horizon: color("#f3b183") };
const GREY = { top: color("#8b97a3"), horizon: color("#c6ced4") };
const GREY_NIGHT = { top: color("#161c2c"), horizon: color("#333a4b") };
const SUNLIGHT = color("#fff1dc");
const LOW_SUN = color("#ff9d55");
const MOONLIGHT = color("#9db4ff");
const MOON = new THREE.Vector3(0.45, 0.75, 0.5).normalize();
const WHITE = color("#ffffff");

/** Values that shaders across the scene read, so one change updates everything. */
export type Weathering = Record<"night" | "snow" | "wet", { value: number }>;
type Patch = (shader: THREE.WebGLProgramParametersWithUniforms) => void;

/**
 * Lets a material take snow on surfaces facing up, and turn dark and glossy when wet.
 * `snowTake` is how much snow it holds: walked paths clear faster than lawns.
 * `key` names the `extra` shader code, because compiled programs are shared by name.
 */
export function weathered<T extends THREE.MeshLambertMaterial | THREE.MeshStandardMaterial>(material: T, weathering: Weathering, snowTake: number, key = "", extra?: Patch) {
  const take = { value: snowTake };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uSnow: weathering.snow, uWet: weathering.wet, uNight: weathering.night, uSnowTake: take });
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uSnow, uWet, uNight, uSnowTake;")
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
        float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        float wet = uWet * smoothstep(0.5, 0.95, up);
        float snowy = uSnow * uSnowTake * smoothstep(0.25, 0.75, up);
        diffuseColor.rgb *= 1.0 - wet * 0.38;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.86, 0.92), snowy);
        #ifdef STANDARD
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, wet);
          roughnessFactor = mix(roughnessFactor, 0.85, snowy);
          metalnessFactor *= 1.0 - snowy;
        #endif`,
      );
    extra?.(shader);
  };
  material.customProgramCacheKey = () => `weathered-${key}`;
  return material;
}

/** Lights both faces of a card alike, using the normals it was given. */
export const oneSided = (fragmentShader: string) =>
  fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"));

const FALL_VERTEX = `
  uniform vec3 uCenter, uOffset, uTail;
  uniform float uAmount, uSize;
  attribute vec2 aInfo;
  varying float vShow;
  const vec3 BOX = vec3(44.0, 26.0, 44.0);
  void main() {
    vec3 p = mod(position * BOX + uOffset - uCenter, BOX) - BOX * 0.5 + uCenter;
    p += uTail * aInfo.x;
    vShow = step(aInfo.y, uAmount) * step(0.0, p.y);
    vec4 view = viewMatrix * vec4(p, 1.0);
    vShow *= smoothstep(1.0, 4.0, -view.z);
    gl_Position = projectionMatrix * view;
    gl_PointSize = uSize / max(1.0, -view.z);
  }`;
const FALL_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uAlpha, uRound;
  varying float vShow;
  void main() {
    float edge = uRound > 0.5 ? smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) : 1.0;
    gl_FragColor = vec4(uColor, uAlpha * vShow * edge);
    if (gl_FragColor.a < 0.01) discard;
    #include <colorspace_fragment>
  }`;

const SKY_FRAGMENT = `
  uniform vec3 uTop, uHorizon, uSun, uGlowColor, uCloudLight, uCloudDark;
  uniform float uGlow, uCloud, uDisc; uniform vec2 uDrift;
  varying vec3 vWay;
  ${NOISE}
  void main() {
    vec3 way = normalize(vWay);
    float high = clamp(way.y, 0.0, 1.0);
    vec3 sky = mix(uHorizon, uTop, 1.0 - pow(1.0 - high, 3.2));
    float near = max(dot(way, uSun), 0.0);
    sky += uGlowColor * uGlow * (pow(near, 700.0) * 0.9 + pow(near, 60.0) * 0.22 + pow(near, 6.0) * 0.12);
    // A flat sheet of cloud overhead, seen in perspective
    vec2 at = way.xz / (high + 0.16) * 1.7 + uDrift;
    float body = fbm(at + fbm(at * 0.6) * 1.4);
    float detail = fbm(at * 5.0 + 11.0);
    float thick = body + (detail - 0.5) * 0.22;
    float edge = mix(0.74, 0.06, uCloud);
    float cover = smoothstep(edge, edge + 0.24, thick);
    float lit = clamp(0.55 + (thick - fbm(at + uSun.xz * 0.18 + fbm((at + uSun.xz * 0.18) * 0.6) * 1.4)) * 2.4, 0.0, 1.0);
    lit = mix(lit, 0.35 + 0.5 * detail * (0.5 + body), smoothstep(0.6, 1.0, uCloud));
    vec3 cloud = mix(uCloudDark, uCloudLight, lit) + uGlowColor * uGlow * pow(near, 14.0) * 0.5;
    sky = mix(sky, cloud, cover * smoothstep(0.0, 0.16, way.y) * 0.94);
    sky += uGlowColor * uGlow * uDisc * smoothstep(0.99985, 0.99992, near) * (1.0 - cover) * 4.0;
    gl_FragColor = vec4(sky, 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (rnd(gl_FragCoord.xy) - 0.5) / 255.0;
  }`;
const SKY_VERTEX = "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";

/** The North Shore, Vancouver Island, and city hills at their real angles, from elevation data. */
function makeSkyline(skyline: number[][]) {
  const group = new THREE.Group();
  const layers = [...skyline].reverse().map((rises, order) => {
    const far = 1 - order / Math.max(1, skyline.length - 1);
    const radius = 1700 + far * 350;
    const points: number[] = [];
    const heights = rises.map((rise) => Math.tan((Math.max(rise, -0.5) * Math.PI) / 180) * radius);
    heights.forEach((height, i) => {
      const next = heights[(i + 1) % heights.length];
      const corner = (k: number, y: number) => {
        const turn = (k / heights.length) * Math.PI * 2;
        return [Math.sin(turn) * radius, y, -Math.cos(turn) * radius];
      };
      points.push(...corner(i, -30), ...corner(i + 1, -30), ...corner(i + 1, next), ...corner(i, -30), ...corner(i + 1, next), ...corner(i, height));
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const uniforms = { uLow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uSnowLine: { value: 90 } };
    const material = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexShader: "varying vec3 vSpot; void main() { vSpot = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 uLow, uHigh, uHaze; uniform float uSnowLine; varying vec3 vSpot; ${NOISE}
        void main() {
          float along = atan(vSpot.x, vSpot.z) * 640.0;
          float folds = fbm(vec2(along * 0.045 + vSpot.y * 0.03, vSpot.y * 0.022));
          float slopes = fbm(vec2(along * 0.16 - vSpot.y * 0.11, vSpot.y * 0.05));
          float white = smoothstep(uSnowLine, uSnowLine + 36.0, vSpot.y + (slopes - 0.5) * 60.0);
          vec3 c = mix(uLow * (0.72 + folds * 0.56), uHigh * (0.62 + slopes * 0.7), white);
          c = mix(c, uHaze, smoothstep(60.0, -10.0, vSpot.y) * 0.55);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = -298 + order;
    group.add(mesh);
    return { uniforms, far };
  });
  const green = color("#2b4148");
  const snow = color("#dfe8f2");
  const night = color("#0b1226");
  return {
    group,
    update(horizon: THREE.Color, day: number, haze: number, snowLine: number) {
      for (const { uniforms, far } of layers) {
        const veil = clamp(0.28 + far * 0.34 + haze, 0, 1);
        uniforms.uLow.value.copy(night).lerp(green, day).lerp(horizon, veil);
        uniforms.uHigh.value.copy(night).lerp(snow, day * 0.92 + 0.05).lerp(horizon, veil * 0.75);
        uniforms.uHaze.value.copy(horizon);
        uniforms.uSnowLine.value = snowLine;
      }
    },
  };
}

type Options = { touch: boolean; still: boolean; skyline: number[][]; renderer: THREE.WebGLRenderer };

/** Sky, light, clouds, stars, rain, and snow. Changes ease in over a second or two. */
export function makeAtmosphere(scene: THREE.Scene, { touch, still, skyline, renderer }: Options) {
  const random = seeded(21);
  const weathering: Weathering = { night: { value: 0 }, snow: { value: 0 }, wet: { value: 0 } };
  const fog = new THREE.Fog("#c3dbec", 220, 1100);
  scene.fog = fog;

  /* Everything far away follows the camera. */
  const backdrop = new THREE.Group();
  scene.add(backdrop);
  const skyUniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uGlow: { value: 0 },
    uGlowColor: { value: new THREE.Color() },
    uCloud: { value: 0 },
    uCloudLight: { value: new THREE.Color() },
    uCloudDark: { value: new THREE.Color() },
    uDrift: { value: new THREE.Vector2() },
    uDisc: { value: 1 },
  };
  const skyMaterial = (uniforms: typeof skyUniforms) =>
    new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 24), skyMaterial(skyUniforms));
  dome.renderOrder = -300;
  backdrop.add(dome);
  const mountains = makeSkyline(skyline);
  backdrop.add(mountains.group);

  /* What glass and metal reflect, and the light that fills shadows: the same sky over a plain ground. */
  const reflected = new THREE.Scene();
  const floorMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2).translate(0, -30, 0), floorMaterial);
  // The sun is left out because the directional light already covers it.
  const mirrorDome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), skyMaterial({ ...skyUniforms, uDisc: { value: 0 } }));
  reflected.add(mirrorDome, floor);
  const baker = new THREE.PMREMGenerator(renderer);
  let baked: THREE.WebGLRenderTarget | null = null;
  let bakedFor = "";
  let sinceBake = 9;
  const bake = () => {
    const next = baker.fromScene(reflected, 0.02, 1, 1000);
    scene.environment = next.texture;
    baked?.dispose();
    baked = next;
  };

  const starCount = 900;
  const starSpots = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const turn = random() * Math.PI * 2;
    const y = 0.06 + random() * 0.94;
    const ring = Math.sqrt(1 - y * y);
    starSpots.set([Math.cos(turn) * ring * 2000, y * 2000, Math.sin(turn) * ring * 2000], i * 3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starSpots, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: "#dfe7ff", size: 1.5, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  stars.renderOrder = -299;
  backdrop.add(stars);

  /* Light */
  const ambient = new THREE.HemisphereLight("#ffffff", "#4a4a3c", 0.3);
  const sunlight = new THREE.DirectionalLight("#ffffff", 2.5);
  const reach = touch ? 55 : 85;
  const texels = touch ? 1024 : 4096;
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(texels, texels);
  Object.assign(sunlight.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: 460 });
  sunlight.shadow.normalBias = 0.06;
  sunlight.shadow.bias = -0.0004;
  sunlight.shadow.radius = touch ? 1.5 : 2.5;
  scene.add(ambient, sunlight, sunlight.target);
  const toLight = new THREE.Vector3(0, 1, 0);

  /* Rain and snow fill a box around the camera and wrap at its edges. */
  const fall = (count: number, line: boolean) => {
    const spots: number[] = [];
    const info: number[] = [];
    for (let i = 0; i < count; i++) {
      const spot = [random(), random(), random()];
      const rank = i / count;
      spots.push(...spot);
      info.push(0, rank);
      if (line) {
        spots.push(...spot);
        info.push(1, rank);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
    geometry.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 2));
    const uniforms = {
      uCenter: { value: new THREE.Vector3() },
      uOffset: { value: new THREE.Vector3() },
      uTail: { value: new THREE.Vector3() },
      uAmount: { value: 0 },
      uSize: { value: 70 },
      uAlpha: { value: line ? 0.26 : 0.85 },
      uRound: { value: line ? 0 : 1 },
      uColor: { value: color("#ffffff") },
    };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: FALL_VERTEX, fragmentShader: FALL_FRAGMENT, transparent: true, depthWrite: false });
    const object = line ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
    object.frustumCulled = false;
    object.renderOrder = 20;
    scene.add(object);
    return { object, uniforms };
  };
  const rain = fall(touch ? 1800 : 5000, true);
  const snow = fall(touch ? 1600 : 4000, false);

  /* `now` chases `goal`, so switching weather fades instead of cutting. */
  type State = { cloud: number; rain: number; snow: number; cover: number; fog: number; altitude: number; azimuth: number; x: number; z: number };
  let goal: State | null = null;
  let now: State | null = null;
  const scratch = new THREE.Color();
  const right = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const middle = new THREE.Vector3();

  const blend = (key: "top" | "horizon", day: number, gold: number, cloud: number, into: THREE.Color) => {
    into.copy(NIGHT[key]).lerp(DAY[key], day).lerp(GOLD[key], gold * 0.85);
    scratch.copy(GREY_NIGHT[key]).lerp(GREY[key], day).lerp(GOLD[key], gold * 0.18);
    return into.lerp(scratch, smooth(0.45, 1, cloud));
  };

  return {
    weathering,
    /** 0 by day, 1 at night. */
    get darkness() {
      return weathering.night.value;
    },
    get raining() {
      return now !== null && Math.max(now.rain, now.snow) > 0.08;
    },

    set(sky: Sky, sun: Sun) {
      goal = { cloud: sky.cloud, rain: sky.rain, snow: sky.snow, cover: sky.snowCover, fog: sky.fog, altitude: sun.altitude, azimuth: sun.azimuth, x: sky.wind.x, z: sky.wind.z };
      now ??= { ...goal };
    },

    update(dt: number, camera: THREE.Vector3, focus: { x: number; z: number }) {
      if (!goal || !now) return;
      for (const key of Object.keys(goal) as (keyof State)[]) now[key] = damp(now[key], goal[key], 1.8, dt);

      const day = smooth(-7, 6, now.altitude);
      const gold = smooth(-8, 0, now.altitude) * (1 - smooth(4, 16, now.altitude));
      const clear = 1 - now.cloud;
      weathering.night.value = 1 - smooth(-5, 3, now.altitude) * (1 - now.cloud * 0.25 * (1 - smooth(5, 20, now.altitude)));
      weathering.snow.value = now.cover;
      weathering.wet.value = clamp(now.rain * 2.5, 0, 1);

      blend("top", day, gold, now.cloud, skyUniforms.uTop.value);
      const horizon = blend("horizon", day, gold, now.cloud, skyUniforms.uHorizon.value);
      skyUniforms.uTop.value.lerp(horizon, now.fog * 0.85);
      fog.color.copy(horizon);
      fog.near = mix(160, 4, Math.sqrt(now.fog));
      fog.far = mix(1500, 110, Math.sqrt(now.fog));

      const turn = (now.azimuth * Math.PI) / 180;
      const rise = (now.altitude * Math.PI) / 180;
      skyUniforms.uSun.value.set(Math.sin(turn) * Math.cos(rise), Math.sin(rise), -Math.cos(turn) * Math.cos(rise));
      skyUniforms.uGlow.value = clear * smooth(-6, 1, now.altitude) * (1 - now.fog);
      skyUniforms.uGlowColor.value.copy(SUNLIGHT).lerp(LOW_SUN, gold);
      skyUniforms.uCloud.value = now.cloud * (1 - now.fog * 0.4);
      const drift = still ? 0 : dt * 0.0011;
      skyUniforms.uDrift.value.x -= now.x * drift;
      skyUniforms.uDrift.value.y -= now.z * drift;
      skyUniforms.uCloudLight.value.copy(horizon).lerp(WHITE, day * mix(0.85, 0.22, now.cloud) * (1 - gold * 0.6)).lerp(LOW_SUN, gold * 0.4 * clear);
      skyUniforms.uCloudDark.value.copy(skyUniforms.uTop.value).lerp(horizon, mix(0.75, 0.2, now.cloud)).multiplyScalar(mix(0.95, 0.72, now.cloud));
      stars.material.opacity = (1 - day) * clamp(1 - now.cloud * 1.3, 0, 1);
      stars.visible = stars.material.opacity > 0.02;

      mountains.update(horizon, day, clamp(now.fog * 2 + smooth(0.6, 1, now.cloud) * 0.3 + gold * 0.1, 0, 1), now.cover > 0.4 ? 20 : 74);

      // By night the same light stands in for the moon. Low suns are lifted a
      // little, or shadows would cover the whole campus for hours in winter.
      const sunUp = now.altitude > -3.5;
      if (sunUp) {
        const lifted = (Math.max(now.altitude, 13) * Math.PI) / 180;
        toLight.set(Math.sin(turn) * Math.cos(lifted), Math.sin(lifted), -Math.cos(turn) * Math.cos(lifted));
        sunlight.color.copy(SUNLIGHT).lerp(LOW_SUN, gold * 0.85);
        sunlight.intensity = 5.2 * smooth(-4, 9, now.altitude) * mix(1, 0.05, smooth(0.3, 1, now.cloud)) * (1 - now.fog * 0.7);
      } else {
        toLight.copy(MOON);
        sunlight.color.copy(MOONLIGHT);
        sunlight.intensity = 0.42 * smooth(-3.5, -9, now.altitude) * mix(1, 0.3, now.cloud);
      }
      ambient.color.copy(horizon).lerp(scratch.copy(SUNLIGHT), day * 0.5);
      ambient.intensity = mix(1.3, 0.55 + now.cloud * 0.2, day);
      scene.environmentIntensity = mix(2.6, mix(1.15, 1.05, now.cloud), day);

      sinceBake += dt;
      const look = [now.cloud, now.fog, now.cover, day, gold].map((value) => Math.round(value * 25)).join() + Math.round(now.azimuth / 6);
      if (look !== bakedFor && sinceBake > 0.7) {
        bakedFor = look;
        sinceBake = 0;
        floorMaterial.color.set("#77756c").lerp(scratch.set("#b9c2cc"), now.cover).multiplyScalar(mix(0.05, 0.85, day));
        bake();
      }

      // Snap the shadow box to whole texels so its edges don't shimmer.
      const texel = (2 * reach) / texels;
      right.set(toLight.z, 0, -toLight.x).normalize();
      upward.crossVectors(toLight, right);
      middle.set(focus.x, 0, focus.z);
      const a = middle.dot(right);
      const b = middle.dot(upward);
      middle.addScaledVector(right, Math.round(a / texel) * texel - a).addScaledVector(upward, Math.round(b / texel) * texel - b);
      sunlight.target.position.copy(middle);
      sunlight.position.copy(middle).addScaledVector(toLight, 230);
      backdrop.position.set(camera.x, 0, camera.z);

      for (const [system, amount, speed, tail, sway] of [
        [rain, now.rain, 17, 0.05, 1],
        [snow, now.snow, 1.7, 0, 0.5],
      ] as const) {
        // Reduced motion: the sky, light, and label still change, but nothing falls.
        system.object.visible = amount > 0.02 && !still;
        if (!system.object.visible) continue;
        const windX = clamp(now.x * sway, -9, 9);
        const windZ = clamp(now.z * sway, -9, 9);
        const { uOffset, uTail, uCenter, uAmount, uColor } = system.uniforms;
        uOffset.value.x += windX * dt;
        uOffset.value.y -= speed * dt;
        uOffset.value.z += windZ * dt;
        uTail.value.set(-windX * tail, speed * tail, -windZ * tail);
        uCenter.value.copy(camera);
        uAmount.value = amount;
        uColor.value.copy(horizon).lerp(WHITE, mix(0.12, 0.6, day));
      }
    },

    dispose() {
      baked?.dispose();
      baker.dispose();
      for (const mesh of [mirrorDome, floor]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

export type Atmosphere = ReturnType<typeof makeAtmosphere>;
