import * as THREE from "three";
import { RANK_COLORS, RANK_INK, UNRANKED_COLOR } from "../../../lib/ranks.ts";
import type { Place } from "./engine.ts";
import { OVERLAY } from "./filterPass.ts";
import { canvasTexture } from "./geometry.ts";
import { clamp } from "./math.ts";

/** Blue marks something you can interact with. It never stands for a rank. */
const ACCENT = "#1d4ed8";
const FONT = '"Atkinson Hyperlegible Next Variable", sans-serif';

/** Ranked medals are filled and lettered; unranked ones are hollow, so they differ by shape. */
function medal(rank: Place["rank"]) {
  return canvasTexture(256, 256, (g) => {
    g.beginPath();
    g.arc(128, 128, 112, 0, 7);
    g.fillStyle = rank ? RANK_COLORS[rank] : "#ffffff";
    g.fill();
    g.lineWidth = rank ? 16 : 26;
    g.strokeStyle = rank ? "#ffffff" : UNRANKED_COLOR;
    g.stroke();
    g.fillStyle = rank ? RANK_INK : "#536071";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `800 ${rank ? 150 : 88}px ${FONT}`;
    g.fillText(rank ?? "WC", 128, rank ? 138 : 134);
  });
}

function nameplate(text: string) {
  const font = `700 52px ${FONT}`;
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = font;
  const width = Math.ceil(probe.measureText(text).width) + 56;
  const map = canvasTexture(width, 88, (g) => {
    g.fillStyle = "rgba(255,255,255,.94)";
    g.beginPath();
    g.roundRect(0, 0, width, 88, 20);
    g.fill();
    g.font = font;
    g.fillStyle = "#0f172a";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, width / 2, 48);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  return { sprite, ratio: width / 88 };
}

export function makeBeacons(scene: THREE.Scene, still: boolean) {
  const group = new THREE.Group();
  scene.add(group);
  const medals = new Map<Place["rank"], THREE.Texture>();
  const medalFor = (rank: Place["rank"]) => {
    const texture = medals.get(rank) ?? medal(rank);
    medals.set(rank, texture);
    return texture;
  };
  const post = new THREE.CylinderGeometry(0.11, 0.16, 4, 8).translate(0, 2, 0);
  const postMaterial = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  const ring = new THREE.RingGeometry(1.75, 2.25, 40).rotateX(-Math.PI / 2);
  const beam = new THREE.CylinderGeometry(0.75, 0.75, 70, 14, 1, true).translate(0, 35, 0);
  const beamFade = canvasTexture(4, 128, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, "#000");
    fade.addColorStop(1, "#fff");
    g.fillStyle = fade;
    g.fillRect(0, 0, 4, 128);
  });

  let beacons: ReturnType<typeof build>[] = [];
  function build(place: Place) {
    const tint = place.rank ? RANK_COLORS[place.rank] : ACCENT;
    const root = new THREE.Group();
    root.position.set(place.door.x, 0, place.door.z);
    const pole = new THREE.Mesh(post, postMaterial);
    pole.castShadow = true;
    const halo = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: tint, transparent: true, depthWrite: false, toneMapped: false }));
    halo.position.y = 0.05;
    const light = new THREE.Mesh(
      beam,
      new THREE.MeshBasicMaterial({ color: tint, alphaMap: beamFade, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }),
    );
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: medalFor(place.rank), transparent: true, fog: false, toneMapped: false }));
    const name = nameplate(place.name.length > 44 ? place.door.code : place.name);
    // Over the beam, which would wash the letter out.
    badge.renderOrder = 5;
    name.sprite.renderOrder = 6;
    for (const part of [halo, light, badge, name.sprite]) part.layers.set(OVERLAY);
    root.add(pole, halo, light, badge, name.sprite);
    group.add(root);
    return { place, root, halo, light, badge, name };
  }
  const clear = () => {
    for (const { root, halo, light, badge, name } of beacons) {
      root.removeFromParent();
      halo.material.dispose();
      light.material.dispose();
      badge.material.dispose();
      name.sprite.material.map?.dispose();
      name.sprite.material.dispose();
    }
    beacons = [];
  };

  return {
    set(places: Place[]) {
      clear();
      beacons = places.map(build);
    },
    /** Sizes medals for the camera and returns the place in reach, if any. */
    update(time: number, camera: THREE.Vector3, player: { x: number; z: number }, darkness: number, reach: number) {
      let inReach: Place | null = null;
      let nearest = reach;
      beacons.forEach(({ place, halo, light, badge, name }, i) => {
        const away = Math.hypot(place.door.x - player.x, place.door.z - player.z);
        const fromCamera = Math.hypot(place.door.x - camera.x, place.door.z - camera.z);
        if (away < nearest) {
          nearest = away;
          inReach = place;
        }
        const size = clamp(fromCamera * 0.052, 1.7, 9);
        const y = 4 + size * 0.5 + (still ? 0 : Math.sin(time * 1.8 + i) * 0.16);
        badge.scale.set(size, size, 1);
        badge.position.y = y;
        name.sprite.visible = away < 60 && away > 3;
        const height = clamp(fromCamera * 0.045, 0.55, 2.4);
        name.sprite.scale.set(height * name.ratio, height, 1);
        name.sprite.position.y = y + size * 0.5 + height * 0.75;
        light.material.opacity = (0.55 + darkness * 0.3) * clamp((away - 8) / 30, 0, 1);
        const pulse = still ? 1 : 1 + Math.sin(time * 3 + i) * 0.05;
        halo.scale.set(pulse, 1, pulse);
      });
      return inReach as Place | null;
    },
    dispose() {
      clear();
      medals.forEach((texture) => texture.dispose());
      beamFade.dispose();
    },
  };
}
