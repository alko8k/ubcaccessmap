import type * as THREE from "three";
import type { Atmosphere } from "./atmosphere.ts";
import { addBuildings } from "./buildings.ts";
import type { Campus } from "./campusData.ts";
import { addGround } from "./ground.ts";
import { addLandmarks } from "./landmarks.ts";
import { addPlants } from "./plants.ts";
import { addProps } from "./props.ts";

export function buildScenery(scene: THREE.Scene, campus: Campus, atmosphere: Atmosphere, options: { touch: boolean; still: boolean }) {
  const ground = addGround(scene, campus, atmosphere, options);
  addBuildings(scene, campus, atmosphere);
  const setPlants = addPlants(scene, campus, atmosphere, options.touch);
  const setLamps = addProps(scene, campus, atmosphere, options.touch);
  const setLandmarks = addLandmarks(scene, campus, atmosphere);
  return {
    update(camera: THREE.Vector3, ahead: { x: number; z: number }, focus: { x: number; z: number }, time: number) {
      ground.update(camera, ahead, time);
      setPlants(camera);
      setLamps(atmosphere.darkness, focus);
      setLandmarks(atmosphere.darkness);
    },
    dispose: ground.dispose,
  };
}
