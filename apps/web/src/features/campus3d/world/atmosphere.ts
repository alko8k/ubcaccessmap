import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Sky, Sun } from "../conditions.ts";
import { clamp, damp, mix, seeded, smooth } from "./math.ts";

const color = (value: string) => new THREE.Color(value);
const NIGHT = { top: color("#101c4a"), horizon: color("#34457f") };
const DAY = { top: color("#1f8fe6"), horizon: color("#cfeefc") };
const GOLD = { top: color("#5d78c4"), horizon: color("#ffb98a") };
const GREY = { top: color("#8fa3b7"), horizon: color("#d3dce4") };
const GREY_NIGHT = { top: color("#1d2746"), horizon: color("#3b476e") };
const SUNLIGHT = color("#fff0d2");
const LOW_SUN = color("#ffb06a");
const MOONLIGHT = color("#a9bcff");
const MOON = new THREE.Vector3(0.45, 0.75, 0.5).normalize();
const WHITE = color("#ffffff");

/** Values that shaders across the scene read, so one change updates everything. */
export type Weathering = Record<"night" | "snow" | "wet", { value: number }>;

/**
 * Lets a material take snow on surfaces facing up, and darken when wet.
 * `snowTake` is how much snow it holds: walked paths clear faster than lawns.
 */
export function weathered<T extends THREE.MeshLambertMaterial>(material: T, weathering: Weathering, snowTake: number, extra?: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
  const take = { value: snowTake };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uSnow: weathering.snow, uWet: weathering.wet, uNight: weathering.night, uSnowTake: take });
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uSnow, uWet, uNight, uSnowTake;")
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
        float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        diffuseColor.rgb *= 1.0 - uWet * 0.22 * smoothstep(0.5, 0.95, up);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), uSnow * uSnowTake * smoothstep(0.25, 0.75, up));`,
      );
    extra?.(shader);
  };
  // Programs are cached by this key, and `extra` changes the code.
  material.customProgramCacheKey = () => `weathered${extra ? "-walls" : ""}`;
  return material;
}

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
    float edge = uRound > 0.5 ? smoothstep(0.5, 0.25, length(gl_PointCoord - 0.5)) : 1.0;
    gl_FragColor = vec4(uColor, uAlpha * vShow * edge);
    if (gl_FragColor.a < 0.01) discard;
    #include <colorspace_fragment>
  }`;

/** Sky, light, clouds, stars, rain, and snow. Changes ease in over a second or two. */
export function makeAtmosphere(scene: THREE.Scene, { touch, still }: { touch: boolean; still: boolean }) {
  const random = seeded(21);
  const weathering: Weathering = { night: { value: 0 }, snow: { value: 0 }, wet: { value: 0 } };
  const fog = new THREE.Fog("#cfeefc", 220, 900);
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
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2200, 32, 24),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        uniform vec3 uTop, uHorizon, uSun, uGlowColor; uniform float uGlow; varying vec3 vWay;
        void main() {
          vec3 way = normalize(vWay);
          vec3 sky = mix(uHorizon, uTop, pow(clamp(way.y * 1.25, 0.0, 1.0), 0.62));
          float near = max(dot(way, uSun), 0.0);
          sky += uGlowColor * uGlow * (smoothstep(0.9991, 0.9995, near) + pow(near, 90.0) * 0.35 + pow(near, 8.0) * 0.12);
          gl_FragColor = vec4(sky, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = -300;
  backdrop.add(dome);

  const starCount = 700;
  const starSpots = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const turn = random() * Math.PI * 2;
    const y = 0.06 + random() * 0.94;
    const ring = Math.sqrt(1 - y * y);
    starSpots.set([Math.cos(turn) * ring * 2000, y * 2000, Math.sin(turn) * ring * 2000], i * 3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starSpots, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: "#ffffff", size: 2.2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
  stars.renderOrder = -299;
  backdrop.add(stars);

  // The North Shore mountains as a stylised silhouette, not a survey.
  const ridges = [
    { radius: 1900, height: 330, tint: color("#a5cfe6"), night: color("#26366c") },
    { radius: 1700, height: 200, tint: color("#82bcd6"), night: color("#1d2a59") },
  ].map((ridge, order) => {
    const steps = 46;
    const points: number[] = [];
    let last: [number, number, number] | null = null;
    for (let i = 0; i <= steps; i++) {
      const turn = -Math.PI * 0.98 + (i / steps) * Math.PI * 0.96;
      const height = ridge.height * (0.35 + 0.65 * Math.sin((i / steps) * Math.PI)) * (0.6 + random() * 0.55);
      const next: [number, number, number] = [Math.cos(turn) * ridge.radius, height, Math.sin(turn) * ridge.radius];
      if (last) {
        points.push(last[0], -20, last[2], next[0], -20, next[2], ...next);
        points.push(last[0], -20, last[2], ...next, ...last);
      }
      last = next;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = -298 + order;
    backdrop.add(mesh);
    return { ...ridge, material };
  });

  const puff = mergeGeometries(
    [[0, 0, 0, 1], [1.1, -0.15, 0.1, 0.75], [-1.15, -0.2, 0, 0.7], [0.4, 0.45, -0.1, 0.7], [2, -0.35, 0, 0.45]].map(
      ([x, y, z, size]) => new THREE.IcosahedronGeometry(size, 2).translate(x, y, z),
    ),
  );
  const MOST_CLOUDS = 46;
  const cloudMaterial = new THREE.MeshLambertMaterial({ fog: false, emissive: "#ffffff" });
  const clouds = new THREE.InstancedMesh(puff, cloudMaterial, MOST_CLOUDS);
  clouds.frustumCulled = false;
  const cloudSpots = Array.from({ length: MOST_CLOUDS }, (_, i) => ({
    turn: i * 2.399 + random() * 0.3,
    away: 800 + random() * 800,
    y: 330 + random() * 280,
    size: 45 + random() * 60,
    spin: random() * 6,
  }));
  backdrop.add(clouds);
  const dummy = new THREE.Object3D();

  /* Light */
  const ambient = new THREE.HemisphereLight("#ffffff", "#b7c98a", 1.75);
  const sunlight = new THREE.DirectionalLight("#ffffff", 2.5);
  const reach = touch ? 60 : 95;
  const texels = touch ? 1024 : 2048;
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(texels, texels);
  Object.assign(sunlight.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: 460 });
  sunlight.shadow.normalBias = 0.12;
  sunlight.shadow.bias = -0.0004;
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
      uSize: { value: 90 },
      uAlpha: { value: line ? 0.42 : 0.92 },
      uRound: { value: line ? 0 : 1 },
      uColor: { value: color(line ? "#d6e6ff" : "#ffffff") },
    };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: FALL_VERTEX, fragmentShader: FALL_FRAGMENT, transparent: true, depthWrite: false });
    const object = line ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
    object.frustumCulled = false;
    object.renderOrder = 20;
    scene.add(object);
    return { object, uniforms };
  };
  const rain = fall(touch ? 1600 : 3600, true);
  const snow = fall(touch ? 1400 : 3000, false);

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
    scratch.copy(GREY_NIGHT[key]).lerp(GREY[key], day).lerp(GOLD[key], gold * 0.25);
    return into.lerp(scratch, smooth(0.35, 1, cloud));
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

    update(dt: number, time: number, camera: THREE.Vector3, focus: { x: number; z: number }) {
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
      fog.near = mix(220, 4, Math.sqrt(now.fog));
      fog.far = mix(900, 110, Math.sqrt(now.fog));

      const turn = (now.azimuth * Math.PI) / 180;
      const rise = (now.altitude * Math.PI) / 180;
      skyUniforms.uSun.value.set(Math.sin(turn) * Math.cos(rise), Math.sin(rise), -Math.cos(turn) * Math.cos(rise));
      skyUniforms.uGlow.value = clear * clear * smooth(-6, 1, now.altitude) * (1 - now.fog);
      skyUniforms.uGlowColor.value.copy(SUNLIGHT).lerp(LOW_SUN, gold);
      stars.material.opacity = (1 - day) * clamp(1 - now.cloud * 1.3, 0, 1);
      stars.visible = stars.material.opacity > 0.02;

      for (const ridge of ridges) {
        ridge.material.color.copy(ridge.night).lerp(ridge.tint, day).lerp(horizon, clamp(now.fog * 2 + now.cloud * 0.35 + gold * 0.3, 0, 1));
      }

      clouds.count = Math.round(mix(4, MOST_CLOUDS, now.cloud));
      const drift = still ? 0 : time * 0.0012 * Math.min(8, 1 + Math.hypot(now.x, now.z));
      cloudSpots.forEach((cloud, i) => {
        dummy.position.set(Math.cos(cloud.turn + drift) * cloud.away, cloud.y, Math.sin(cloud.turn + drift) * cloud.away);
        const size = cloud.size * mix(1, 1.9, smooth(0.5, 1, now!.cloud));
        dummy.scale.set(size, size * 0.55, size * 0.75);
        dummy.rotation.y = cloud.spin;
        dummy.updateMatrix();
        clouds.setMatrixAt(i, dummy.matrix);
      });
      clouds.instanceMatrix.needsUpdate = true;
      // Mostly self-lit, or the green of the ground shows on their undersides.
      cloudMaterial.color.copy(WHITE).lerp(horizon, 0.25 + now.cloud * 0.4).multiplyScalar(mix(0.5, 0.18, now.cloud));
      cloudMaterial.emissive.copy(horizon).multiplyScalar(mix(0.5, 0.72, day));
      clouds.visible = now.fog < 0.7;

      // By night the same light stands in for the moon. Low suns are lifted a
      // little, or shadows would cover the whole campus for hours in winter.
      const sunUp = now.altitude > -3.5;
      if (sunUp) {
        const lifted = (Math.max(now.altitude, 14) * Math.PI) / 180;
        toLight.set(Math.sin(turn) * Math.cos(lifted), Math.sin(lifted), -Math.cos(turn) * Math.cos(lifted));
        sunlight.color.copy(SUNLIGHT).lerp(LOW_SUN, gold * 0.8);
        sunlight.intensity = 2.6 * smooth(-4, 7, now.altitude) * mix(1, 0.12, now.cloud) * (1 - now.fog * 0.6);
      } else {
        toLight.copy(MOON);
        sunlight.color.copy(MOONLIGHT);
        sunlight.intensity = 0.75 * smooth(-3.5, -9, now.altitude) * mix(1, 0.4, now.cloud);
      }
      ambient.color.copy(horizon).lerp(WHITE, 0.45);
      ambient.groundColor.set("#b7c98a").lerp(scratch.set("#39477a"), 1 - day);
      ambient.intensity = mix(1.55, 1.75 + now.cloud * 0.75, day);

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
        [rain, now.rain, 17, 0.045, 1],
        [snow, now.snow, 1.7, 0, 0.5],
      ] as const) {
        // Reduced motion: the sky, light, and label still change, but nothing falls.
        system.object.visible = amount > 0.02 && !still;
        if (!system.object.visible) continue;
        const windX = clamp(now.x * sway, -9, 9);
        const windZ = clamp(now.z * sway, -9, 9);
        const { uOffset, uTail, uCenter, uAmount } = system.uniforms;
        uOffset.value.x += windX * dt;
        uOffset.value.y -= speed * dt;
        uOffset.value.z += windZ * dt;
        uTail.value.set(-windX * tail, speed * tail, -windZ * tail);
        uCenter.value.copy(camera);
        uAmount.value = amount;
      }
    },
  };
}

export type Atmosphere = ReturnType<typeof makeAtmosphere>;
