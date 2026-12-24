import * as THREE from "three";
import type { RankLetter } from "@ubc-access-map/shared";
import type { Avatar } from "../avatar.ts";
import { makeAtmosphere } from "./atmosphere.ts";
import { makeBeacons } from "./beacons.ts";
import type { Campus, Door } from "./campusData.ts";
import { makeFilter, OVERLAY } from "./filterPass.ts";
import { groundLayer, pathGeometry } from "./geometry.ts";
import { makeInput } from "./input.ts";
import { clamp, damp, dampAngle, START } from "./math.ts";
import { makeMinimap } from "./minimap.ts";
import { makePerson, type Person } from "./person.ts";
import { nearestRoute, pointAlong, progress, streetAt, type WalkRoute } from "./routes.ts";
import { buildScenery } from "./scenery.ts";

/** A building with washrooms, and the best rank among them. */
export type Place = { door: Door; buildingId: string; name: string; rank: RankLetter | null };

type Options = {
  root: HTMLElement;
  minimap: HTMLCanvasElement;
  campus: Campus;
  avatar: Avatar;
  touch: boolean;
  still: boolean;
  onNear: (place: Place | null) => void;
  onAct: () => void;
  onMove: () => void;
  onNextFilter: () => void;
  onStreet: (name: string) => void;
  onRoute: (route: { code: string; left: number } | null) => void;
};

const WALK = 7;
const RUN = 14;
const REACH = 5.5;
const DOTS = 16;
const CONFETTI = 90;
const EDGE = { west: -530, east: 655, north: -500, south: 740 };

export function startCampus({ root, minimap, campus, avatar, touch, still, onNear, onAct, onMove, onNextFilter, onStreet, onRoute }: Options) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  let sharpness = Math.min(devicePixelRatio, touch ? 1.5 : 2);
  renderer.setPixelRatio(sharpness);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  const filter = makeFilter(renderer, still);
  const canvas = renderer.domElement;
  canvas.className = "c3-canvas";
  root.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.25, 2600);
  const atmosphere = makeAtmosphere(scene, { touch, still, skyline: campus.skyline, renderer });
  const scenery = buildScenery(scene, campus, atmosphere, { touch, still });
  const beacons = makeBeacons(scene, still);
  const drawMinimap = makeMinimap(minimap, campus);
  let person: Person = makePerson(avatar);
  scene.add(person.group);

  /* `inset` is how much of the view a panel covers, so the character stays in the rest. */
  const inset = { right: 0, bottom: 0 };
  const resize = () => {
    const width = root.clientWidth || 1;
    const height = root.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = width < height ? 70 : 58;
    if (inset.right || inset.bottom) camera.setViewOffset(width, height, inset.right / 2, inset.bottom / 2, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  resize();

  const player = { ...START, y: 0, rise: 0, speed: 0, real: 0 };
  const view = { yaw: START.heading, pitch: 0.17, distance: 7.5, actual: 7.5, snap: true };
  let mirror = false;
  let places: Place[] = [];
  let near: Place | null = null;
  let mode = avatar.moves;

  /* Route */
  const lineMaterials = [new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }), new THREE.MeshBasicMaterial({ color: "#1d4ed8", toneMapped: false })];
  const dots = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.3, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#ffffff", depthWrite: false, toneMapped: false }),
    DOTS,
  );
  dots.layers.set(OVERLAY);
  dots.renderOrder = -50;
  dots.visible = false;
  dots.frustumCulled = false;
  scene.add(dots);
  let route: WalkRoute | null = null;
  let targets: Door[] = [];
  let lines: THREE.Mesh[] = [];
  const dropLines = () => {
    for (const line of lines) {
      line.removeFromParent();
      line.geometry.dispose();
    }
    lines = [];
    dots.visible = false;
  };
  function stopRoute() {
    dropLines();
    if (route) onRoute(null);
    route = null;
  }
  function startRoute(doors: Door[]) {
    dropLines();
    targets = doors;
    route = nearestRoute(campus, player.x, player.z, doors);
    if (route) {
      const strip = [{ p: route.points, w: 1.5 }];
      lines = [
        groundLayer(pathGeometry(strip), lineMaterials[0], 45),
        groundLayer(pathGeometry(strip, -0.25), lineMaterials[1], 46),
      ];
      for (const line of lines) line.layers.set(OVERLAY);
      scene.add(...lines);
      dots.visible = true;
    }
    onRoute(route && { code: route.door.code, left: route.length });
    return route !== null;
  }

  /* Confetti */
  const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.15), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONFETTI);
  const confettiColors = ["#ffd34d", "#1d4ed8", "#e2452f", "#2fa39b", "#ffffff"].map((value) => new THREE.Color(value));
  for (let i = 0; i < CONFETTI; i++) confetti.setColorAt(i, confettiColors[i % confettiColors.length]);
  confetti.visible = false;
  confetti.frustumCulled = false;
  scene.add(confetti);
  let bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number }[] = [];
  let partyLeft = 0;

  const jump = () => {
    if (!player.y && !mirror && mode !== "wheelchair") player.rise = 6.6;
  };
  const input = makeInput(root, canvas, touch, (code) => {
    if (code === "KeyE") onAct();
    if (code === "KeyF") onNextFilter();
    if (code === "Space") jump();
    if (/^(Key[WASD]|Arrow)/.test(code)) onMove();
  });

  const target = new THREE.Vector3();
  const wanted = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  let slow = 0;

  function movePlayer(dt: number) {
    const steer = mirror ? { x: 0, y: 0 } : input.move();
    const push = Math.hypot(steer.x, steer.y);
    player.speed = damp(player.speed, push * (input.running() ? RUN : WALK), push ? 9 : 14, dt);
    if (player.speed < 0.02) player.speed = 0;
    if (push > 0.05) {
      const { yaw } = view;
      const heading = Math.atan2(Math.sin(yaw) * steer.y - Math.cos(yaw) * steer.x, Math.cos(yaw) * steer.y + Math.sin(yaw) * steer.x);
      player.heading = dampAngle(player.heading, heading, 12, dt);
      view.yaw -= steer.x * 0.75 * dt;
    }
    const { x, z } = player;
    if (player.speed) {
      const step = player.speed * dt;
      const [nextX, nextZ] = campus.collider.move(x, z, Math.sin(player.heading) * step, Math.cos(player.heading) * step, 0.5);
      player.x = clamp(nextX, EDGE.west, EDGE.east);
      player.z = clamp(nextZ, EDGE.north, EDGE.south);
    }
    player.real = Math.hypot(player.x - x, player.z - z) / dt;
    if (player.rise || player.y) {
      player.rise -= 18 * dt;
      player.y = Math.max(0, player.y + player.rise * dt);
      if (!player.y) player.rise = 0;
    }
    person.group.position.set(player.x, player.y, player.z);
    person.group.rotation.y = player.heading;
    person.update(dt, { speed: player.real, airborne: player.y > 0, umbrella: atmosphere.raining });
  }

  function moveCamera(dt: number) {
    const drag = input.take();
    const rate = touch ? 0.0065 : 0.0048;
    view.yaw -= drag.x * rate;
    if (!mirror) {
      view.pitch = clamp(view.pitch + drag.y * rate * 0.7, -0.12, 1.25);
      view.distance = clamp(view.distance * Math.exp(drag.zoom * 0.0012), 3, 26);
    }
    const pitch = mirror ? 0.06 : view.pitch;
    const distance = mirror ? 3.7 : view.distance;
    const ahead = mirror ? 0 : 3;
    target.set(player.x, (mirror ? 1.15 : 1.95) + player.y * 0.6, player.z);
    wanted.set(
      target.x - Math.sin(view.yaw) * Math.cos(pitch) * distance,
      Math.max(0.5, target.y + Math.sin(pitch) * distance),
      target.z - Math.cos(view.yaw) * Math.cos(pitch) * distance,
    );
    const clear = campus.collider.sight(target, wanted);
    const room = clear < 1 ? Math.max(1.1, distance * clear - 0.6) : distance;
    view.actual = view.snap ? room : damp(view.actual, room, room < view.actual ? 22 : 4, dt);
    view.snap = false;
    camera.position.lerpVectors(target, wanted, Math.min(1, view.actual / distance));
    camera.lookAt(target.x + Math.sin(view.yaw) * ahead, target.y + (mirror ? 0 : 0.75), target.z + Math.cos(view.yaw) * ahead);
    person.group.visible = view.actual > 1.5;
  }

  function animateExtras(dt: number, time: number) {
    if (route) {
      const gap = route.length / DOTS;
      const slide = still ? 0.5 : ((time * 5) / gap) % 1;
      for (let i = 0; i < DOTS; i++) {
        const [x, z] = pointAlong(route, (slide + i) * gap);
        dummy.position.set(x, 0, z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dots.setMatrixAt(i, dummy.matrix);
      }
      dots.instanceMatrix.needsUpdate = true;
    }
    if (partyLeft > 0) {
      partyLeft -= dt;
      bits.forEach((bit, i) => {
        bit.vy -= 11 * dt;
        bit.x += bit.vx * dt;
        bit.y = Math.max(0.05, bit.y + bit.vy * dt);
        bit.z += bit.vz * dt;
        bit.spin += dt * 7;
        dummy.position.set(bit.x, bit.y, bit.z);
        dummy.rotation.set(bit.spin, bit.spin * 0.7, i);
        dummy.updateMatrix();
        confetti.setMatrixAt(i, dummy.matrix);
      });
      confetti.instanceMatrix.needsUpdate = true;
      confetti.visible = partyLeft > 0;
    }
  }

  /** Things nobody needs updated 60 times a second. */
  function checkSurroundings() {
    onStreet(streetAt(campus, player.x, player.z));
    if (!route) return;
    if (near?.door === route.door) {
      stopRoute();
      return;
    }
    const { off, left } = progress(route, player.x, player.z);
    if (off > 22) startRoute(targets);
    else onRoute({ code: route.door.code, left });
  }

  /** Draws fewer pixels when the device can't keep up, checking every 40 frames. Browsers hold pages at 30 a second to save battery, which doesn't count. */
  let frames = 0;
  let spent = 0;
  function easeLoad(dt: number) {
    spent += dt;
    if (++frames < 40) return;
    const average = spent / frames;
    frames = spent = 0;
    if (average > 1 / 27 && sharpness > 0.7) {
      sharpness = Math.max(0.7, sharpness * 0.82);
      renderer.setPixelRatio(sharpness);
      resize();
    }
  }

  let frame = 0;
  let last = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = clamp((now - last) / 1000, 0.001, 0.05);
    last = now;
    const time = now / 1000;
    movePlayer(dt);
    moveCamera(dt);
    const ahead = mirror ? 0 : (touch ? 60 : 95) * 0.6;
    atmosphere.update(dt, camera.position, { x: player.x + Math.sin(view.yaw) * ahead, z: player.z + Math.cos(view.yaw) * ahead });
    const facing = { x: Math.sin(view.yaw), z: Math.cos(view.yaw) };
    scenery.update(camera.position, facing, { x: player.x + facing.x * 8, z: player.z + facing.z * 8 }, time);
    const found = beacons.update(time, camera.position, player, atmosphere.darkness, REACH);
    if (found !== near) {
      near = found;
      onNear(near);
    }
    animateExtras(dt, time);
    slow -= dt;
    if (slow <= 0) {
      slow = 0.3;
      checkSurroundings();
    }
    drawMinimap(player, view.yaw, places, route);
    filter.render(scene, camera, time);
    easeLoad(dt);
  };
  frame = requestAnimationFrame(tick);

  return {
    jump,
    startRoute,
    stopRoute,
    setSky: atmosphere.set,
    setFilter: filter.set,
    setPlaces(next: Place[]) {
      places = next;
      near = null;
      onNear(null);
      beacons.set(next);
    },
    setAvatar(next: Avatar) {
      person.dispose();
      person = makePerson(next);
      mode = next.moves;
      scene.add(person.group);
    },
    /** Turns the camera to face the character, for the character creator. */
    setMirror(on: boolean) {
      if (on === mirror) return;
      mirror = on;
      view.yaw = on ? player.heading + Math.PI + 0.35 : player.heading;
      view.snap = true;
    },
    setInset(right: number, bottom: number) {
      Object.assign(inset, { right, bottom });
      resize();
    },
    celebrate() {
      if (still) return;
      bits = Array.from({ length: CONFETTI }, () => {
        const turn = Math.random() * Math.PI * 2;
        const speed = 1.5 + Math.random() * 3.5;
        return { x: player.x, y: 1.8, z: player.z, vx: Math.cos(turn) * speed, vy: 5 + Math.random() * 5, vz: Math.sin(turn) * speed, spin: Math.random() * 6 };
      });
      partyLeft = 2.6;
    },
    /** Metres from the player to a door. */
    distanceTo: (door: Door) => Math.hypot(door.x - player.x, door.z - player.z),
    /** For automated checks. Only wired up in development. */
    debug: {
      place(x: number, z: number, heading = view.yaw) {
        Object.assign(player, { x, z, heading });
        view.yaw = heading;
        view.snap = true;
      },
      look: (yaw: number, pitch: number, distance: number) => Object.assign(view, { yaw, pitch, distance, snap: true }),
      state: () => ({ x: player.x, y: player.y, z: player.z, yaw: view.yaw, dark: atmosphere.darkness, sharpness, ...renderer.info.render }),
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      input.dispose();
      dropLines();
      lineMaterials.forEach((material) => material.dispose());
      beacons.dispose();
      person.dispose();
      scene.traverse((object) => {
        const { geometry, material } = object as THREE.Mesh;
        geometry?.dispose();
        for (const one of [material ?? []].flat() as THREE.MeshBasicMaterial[]) {
          one.map?.dispose();
          one.dispose();
        }
      });
      scenery.dispose();
      atmosphere.dispose();
      filter.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

export type CampusGame = ReturnType<typeof startCampus>;
