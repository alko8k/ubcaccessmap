import * as THREE from "three";
import type { Avatar } from "../avatar.ts";
import { clamp, damp } from "./math.ts";

export type Motion = { speed: number; airborne: boolean; umbrella: boolean };

/** A character about 1.8 m tall that faces +z. Rebuild it to change the look. */
export function makePerson(avatar: Avatar) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const materials = new Map<string, THREE.MeshLambertMaterial>();
  const paint = (color: string) => {
    const known = materials.get(color);
    if (known) return known;
    const material = new THREE.MeshLambertMaterial({ color });
    materials.set(color, material);
    return material;
  };
  const add = (geometry: THREE.BufferGeometry, color: string, at: [number, number, number], parent: THREE.Object3D = body) => {
    const mesh = new THREE.Mesh(geometry, paint(color));
    mesh.position.set(...at);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const dome = (radius: number, cut = 1.75) => new THREE.SphereGeometry(radius, 20, 12, 0, Math.PI * 2, 0, cut);

  const { skin, top, bottomsColor } = avatar;
  const seated = avatar.moves === "wheelchair";
  const shoes = "#f7f7f2";

  /* Torso and head */
  add(new THREE.CapsuleGeometry(0.23, 0.36, 4, 12), top, [0, 1.13, 0]).scale.z = 0.75;
  add(new THREE.CylinderGeometry(0.09, 0.1, 0.12, 10), skin, [0, 1.44, 0]);
  add(new THREE.SphereGeometry(0.21, 20, 14), skin, [0, 1.63, 0]);
  for (const x of [-0.075, 0.075]) add(new THREE.SphereGeometry(0.026, 8, 8), "#1a1512", [x, 1.65, 0.2]);
  if (avatar.glasses) {
    for (const x of [-0.08, 0.08]) add(new THREE.TorusGeometry(0.056, 0.011, 6, 18), "#14213d", [x, 1.65, 0.215]);
    add(new THREE.BoxGeometry(0.05, 0.012, 0.012), "#14213d", [0, 1.655, 0.225]);
  }

  /* Hair. A hijab covers it. */
  const { hair, hairColor, headwear, headwearColor } = avatar;
  if (hair !== "none" && headwear !== "hijab") {
    add(dome(0.225), hairColor, [0, 1.67, -0.025]).rotation.x = -0.25;
    if (hair === "long") {
      add(new THREE.CapsuleGeometry(0.17, 0.26, 4, 12), hairColor, [0, 1.48, -0.13]).scale.z = 0.55;
    } else if (hair === "bun") {
      add(new THREE.SphereGeometry(0.1, 12, 10), hairColor, headwear === "none" ? [0, 1.89, -0.1] : [0, 1.6, -0.27]);
    } else if (hair === "curly") {
      for (let i = 0; i < 13; i++) {
        const turn = i * 2.4;
        const drop = i / 13;
        const ring = 0.21 * Math.sqrt(drop);
        // Curls that would land on the face go to the back instead.
        const z = Math.cos(turn) * ring;
        add(new THREE.IcosahedronGeometry(0.09, 1), hairColor, [Math.sin(turn) * ring, 1.87 - drop * 0.2, (z > 0.08 ? -z : z) - 0.04]);
      }
    }
  }
  if (headwear === "cap") {
    add(dome(0.235, 1.5), headwearColor, [0, 1.69, -0.01]).rotation.x = -0.12;
    const brim = add(new THREE.CylinderGeometry(0.17, 0.17, 0.025, 20), headwearColor, [0, 1.73, 0.2]);
    brim.scale.z = 0.8;
    brim.rotation.x = 0.12;
  } else if (headwear === "toque") {
    add(dome(0.24, 1.5), headwearColor, [0, 1.71, -0.015]).scale.y = 1.15;
    add(new THREE.TorusGeometry(0.215, 0.045, 8, 24), headwearColor, [0, 1.74, -0.015]).rotation.x = Math.PI / 2;
    add(new THREE.SphereGeometry(0.075, 10, 8), "#ffffff", [0, 2.02, -0.02]);
  } else if (headwear === "hijab") {
    add(new THREE.SphereGeometry(0.245, 20, 14), headwearColor, [0, 1.65, -0.06]);
    add(new THREE.TorusGeometry(0.185, 0.05, 8, 24), headwearColor, [0, 1.63, 0.06]);
    add(new THREE.CylinderGeometry(0.15, 0.27, 0.24, 18), headwearColor, [0, 1.42, 0]).scale.z = 0.85;
  }

  if (avatar.backpack) {
    const pack = add(new THREE.BoxGeometry(0.34, 0.44, 0.18), avatar.backpackColor, [0, 1.16, -0.25]);
    add(new THREE.BoxGeometry(0.24, 0.16, 0.08), avatar.backpackColor, [0, -0.1, -0.12], pack);
  }

  /* Limbs hang from a joint, so swinging one is a single rotation. */
  const joint = (x: number, y: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    body.add(pivot);
    return pivot;
  };
  const arms = [-0.29, 0.29].map((x) => {
    const arm = joint(x, 1.36);
    add(new THREE.CapsuleGeometry(0.07, 0.42, 3, 10), top, [0, -0.24, 0], arm);
    add(new THREE.SphereGeometry(0.075, 10, 8), skin, [0, -0.49, 0], arm);
    return arm;
  });
  const bare = avatar.bottoms !== "pants";
  const legs: THREE.Group[] = [];
  const wheels: THREE.Group[] = [];
  if (seated) {
    for (const x of [-0.11, 0.11]) {
      const thigh = add(new THREE.CapsuleGeometry(0.1, 0.3, 3, 10), bottomsColor, [x, 0.84, 0.2]);
      thigh.rotation.x = Math.PI / 2;
      add(new THREE.CapsuleGeometry(0.075, 0.28, 3, 10), bare ? skin : bottomsColor, [x, 0.62, 0.42]);
      add(new THREE.BoxGeometry(0.15, 0.1, 0.27), shoes, [x, 0.42, 0.47]);
    }
    if (avatar.bottoms === "skirt") add(new THREE.BoxGeometry(0.42, 0.14, 0.42), bottomsColor, [0, 0.85, 0.18]);
    const frame = "#2b3650";
    add(new THREE.BoxGeometry(0.46, 0.06, 0.46), frame, [0, 0.72, 0.08]);
    add(new THREE.BoxGeometry(0.44, 0.44, 0.05), frame, [0, 0.98, -0.18]);
    add(new THREE.BoxGeometry(0.34, 0.03, 0.2), frame, [0, 0.36, 0.47]);
    for (const x of [-0.31, 0.31]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, 0.62, 0);
      body.add(wheel);
      add(new THREE.TorusGeometry(0.29, 0.026, 8, 28), "#161c2b", [0, 0, 0], wheel).rotation.y = Math.PI / 2;
      add(new THREE.TorusGeometry(0.245, 0.012, 6, 28), "#c4cad6", [Math.sign(x) * 0.04, 0, 0], wheel).rotation.y = Math.PI / 2;
      for (let i = 0; i < 4; i++) {
        add(new THREE.CylinderGeometry(0.007, 0.007, 0.56, 4), "#c4cad6", [0, 0, 0], wheel).rotation.x = (i * Math.PI) / 4;
      }
      wheels.push(wheel);
      add(new THREE.TorusGeometry(0.055, 0.022, 6, 14), "#161c2b", [x * 0.65, 0.4, 0.33]).rotation.y = Math.PI / 2;
    }
    // Everything above is drawn at standing height, then lowered onto the wheels.
    body.position.y = -0.31;
  } else {
    for (const x of [-0.11, 0.11]) {
      const leg = joint(x, 0.82);
      if (bare) {
        add(new THREE.CapsuleGeometry(0.075, 0.56, 3, 10), skin, [0, -0.32, 0], leg);
        if (avatar.bottoms === "shorts") add(new THREE.CylinderGeometry(0.115, 0.125, 0.32, 12), bottomsColor, [0, -0.12, 0], leg);
      } else {
        add(new THREE.CapsuleGeometry(0.095, 0.56, 3, 10), bottomsColor, [0, -0.32, 0], leg);
      }
      add(new THREE.BoxGeometry(0.17, 0.11, 0.3), shoes, [0, -0.76, 0.05], leg);
      legs.push(leg);
    }
    if (avatar.bottoms === "skirt") {
      add(new THREE.CylinderGeometry(0.2, 0.33, 0.42, 18), bottomsColor, [0, 0.72, 0]).scale.z = 0.85;
    } else {
      add(new THREE.CylinderGeometry(0.21, 0.2, 0.16, 14), bottomsColor, [0, 0.84, 0]).scale.z = 0.75;
    }
  }

  let cane: THREE.Group | null = null;
  if (avatar.moves === "cane") {
    // A long white cane: held at the waist, tip on the ground ahead.
    cane = new THREE.Group();
    cane.position.set(0.24, 0.98, 0.3);
    body.add(cane);
    add(new THREE.CylinderGeometry(0.016, 0.016, 1.02, 8), "#ffffff", [0, -0.5, 0], cane);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8), "#d5281f", [0, -1.12, 0], cane);
    add(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 8), "#1a1512", [0, 0.06, 0], cane);
  }

  const umbrella = new THREE.Group();
  umbrella.position.set(-0.2, 1.5, seated ? -0.02 : 0.24);
  umbrella.rotation.x = -0.08;
  add(new THREE.CylinderGeometry(0.014, 0.014, 0.95, 6), "#3b4358", [0, 0.42, 0], umbrella);
  const canopy = add(new THREE.ConeGeometry(0.86, 0.34, 8, 1, true), headwearColor === top ? "#ffc82e" : headwearColor, [0.1, 0.92, 0], umbrella);
  canopy.material = canopy.material.clone();
  canopy.material.side = THREE.DoubleSide;
  umbrella.visible = false;
  body.add(umbrella);

  let phase = 0;
  let stride = 0;
  let raised = 0;
  return {
    group,
    update(dt: number, { speed, airborne, umbrella: open }: Motion) {
      stride = damp(stride, airborne ? 0.35 : clamp(speed / 7, 0, 1), 10, dt);
      phase += dt * (4 + speed * 0.95);
      const swing = Math.sin(phase);
      const holding = open && avatar.umbrella;
      raised = damp(raised, holding ? 1 : 0, 10, dt);
      umbrella.visible = raised > 0.03;
      umbrella.scale.setScalar(Math.max(0.03, raised));

      legs.forEach((leg, i) => {
        leg.rotation.x = (i ? -swing : swing) * stride * 0.95;
      });
      wheels.forEach((wheel) => {
        wheel.rotation.x += (speed * dt) / 0.31;
      });
      arms.forEach((arm, i) => {
        const push = seated ? -0.35 - swing * stride * 0.55 : (i ? -swing : swing) * -stride * 0.85;
        arm.rotation.x = push;
        arm.rotation.z = (i ? 1 : -1) * 0.12;
      });
      // The chair carries its own umbrella, which leaves both hands for the wheels.
      if (!seated) arms[0].rotation.x += (-1.95 - arms[0].rotation.x) * raised;
      if (cane) {
        arms[1].rotation.x = -0.75;
        cane.rotation.set(-0.62, 0, Math.sin(phase * 0.5) * (0.05 + stride * 0.28), "ZXY");
      }
      if (!seated) {
        body.position.y = Math.abs(swing) * stride * 0.07;
        body.rotation.x = stride * 0.1;
      }
    },
    dispose() {
      group.removeFromParent();
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
    },
  };
}

export type Person = ReturnType<typeof makePerson>;
