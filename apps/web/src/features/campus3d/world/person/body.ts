import * as THREE from "three";
import type { Avatar } from "../../avatar.ts";
import { clamp, damp, mix, smooth } from "../math.ts";
import type { Clip, Rig } from "./assets.ts";
import type { Chair } from "./props.ts";

export type Motion = { speed: number; airborne: boolean; umbrella: boolean };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const SIDES = ["L", "R"] as const;
type Side = (typeof SIDES)[number];

/** A rotation from two directions: `along` exactly, and `up` as closely as it can. */
function frame(along: THREE.Vector3, up: THREE.Vector3) {
  const y = along.clone().normalize();
  const x = V().crossVectors(up, y).normalize();
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y)));
}

const bend = (axis: THREE.Vector3, angle: number) => Q().setFromAxisAngle(axis, angle);

/** The part of a rotation that spins around an axis. */
function twistOf(q: THREE.Quaternion, axis: THREE.Vector3) {
  const along = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  const twist = new THREE.Quaternion(axis.x * along, axis.y * along, axis.z * along, q.w);
  return twist.lengthSq() < 1e-8 ? twist.identity() : twist.normalize();
}

/** A looping stride: one rotation per joint and the sway of the hips. */
function readClip({ data, frames, hip, stride }: Clip, joints: number) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const values = Float32Array.from(new Int16Array(bytes.buffer), (v) => v / 32767);
  const width = joints * 4 + 3;
  const a = Q();
  const b = Q();
  return {
    stride,
    joint(phase: number, joint: number, out: THREE.Quaternion) {
      const at = phase * frames;
      const i = Math.floor(at) % frames;
      const j = (i + 1) % frames;
      a.fromArray(values, i * width + joint * 4);
      b.fromArray(values, j * width + joint * 4);
      return out.slerpQuaternions(a, b, at - Math.floor(at)).normalize();
    },
    hips(phase: number, out: THREE.Vector3) {
      const at = phase * frames;
      const i = Math.floor(at) % frames;
      const j = (i + 1) % frames;
      out.fromArray(values, i * width + joints * 4).lerp(V().fromArray(values, j * width + joints * 4), at - Math.floor(at));
      out.y += hip;
      return out;
    },
  };
}

/**
 * The skeleton and everything that moves it. Bones rest unrotated, so a bone's
 * rotation is simply how far it has turned from the rest pose, in model axes.
 */
export function makeBody(rig: Rig, avatar: Avatar, props: { chair: Chair | null; cane: THREE.Group | null; umbrella: THREE.Group }) {
  const rest = new Map(rig.bones.map(([name, , x, y, z]) => [name, V(x, y, z)]));
  const bones = rig.bones.map(([name]) => Object.assign(new THREE.Bone(), { name }));
  rig.bones.forEach(([, parent, x, y, z], i) => {
    bones[i].position.set(x, y, z);
    if (parent < 0) return;
    bones[parent].add(bones[i]);
    bones[i].position.sub(rest.get(rig.bones[parent][0])!);
  });
  const root = bones[0];
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const byName = new Map(bones.map((bone) => [bone.name, bone]));
  const bone = (name: string) => byName.get(name)!;
  const at = (name: string) => rest.get(name)!;
  const toward = (from: string, to: string) => at(to).clone().sub(at(from));
  SIDES.forEach((side, i) => {
    const eye = rig.eyes[avatar.face][i];
    bone(`eye.${side}`).position.fromArray(eye).sub(at("head"));
    bone(`orbicularis03.${side}`).position.copy(bone(`eye.${side}`).position);
  });

  const joints = rig.joints.map(bone);
  const clips = { walk: readClip(rig.clips.walk, joints.length), run: readClip(rig.clips.run, joints.length) };

  /** Where a bone is and how far it has turned, in the character's own space. */
  function model(name: string) {
    const chain: THREE.Object3D[] = [];
    for (let b: THREE.Object3D | null = bone(name); b && (b as THREE.Bone).isBone; b = b.parent) chain.unshift(b);
    const place = V();
    const turn = Q();
    for (const b of chain) {
      place.add(b.position.clone().applyQuaternion(turn));
      turn.multiply(b.quaternion);
    }
    return { place, turn };
  }
  const parentTurn = (name: string) => {
    const parent = bone(name).parent!;
    return (parent as THREE.Bone).isBone ? model(parent.name).turn : Q();
  };
  /** Turns a bone to face a way in model space, or part of the way there. */
  function face(name: string, turn: THREE.Quaternion, amount = 1) {
    const local = parentTurn(name).invert().multiply(turn);
    bone(name).quaternion.slerp(local, amount);
  }

  const LIMBS = {
    arm: ["upperarm01", "lowerarm01", "wrist"],
    leg: ["upperleg01", "lowerleg01", "foot"],
  } as const;
  /** Bends an elbow or knee so the hand or foot lands on a target. */
  function reach(limb: "arm" | "leg", side: Side, target: THREE.Vector3, pole: THREE.Vector3, amount = 1) {
    if (amount < 0.001) return;
    const [upper, lower, end] = LIMBS[limb].map((name) => `${name}.${side}`);
    const u = toward(upper, lower);
    const l = toward(lower, end);
    const from = model(upper).place;
    const line = target.clone().sub(from);
    const [a, b] = [u.length(), l.length()];
    const d = clamp(line.length(), Math.abs(a - b) + 0.01, (a + b) * 0.998);
    line.normalize();
    const out = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    const joint = from.clone().addScaledVector(line, along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along)));
    const hand = from.clone().addScaledVector(line, d);
    const u2 = joint.clone().sub(from);
    const l2 = hand.sub(joint);
    const hinge = limb === "arm" ? V().crossVectors(u, l).normalize() : X;
    const hinge2 = V().crossVectors(u2, l2).normalize();
    face(upper, frame(u2, hinge2).multiply(frame(u, hinge).invert()), amount);
    face(lower, frame(l2, hinge2).multiply(frame(l, hinge).invert()), amount);
  }

  /* Hands: which way the fingers and palm face at rest, and the axis they curl around. */
  const hands = Object.fromEntries(
    SIDES.map((side) => {
      const fingers = toward(`wrist.${side}`, `finger3-1.${side}`).normalize();
      const across = toward(`finger5-1.${side}`, `finger2-1.${side}`).normalize();
      const palm = V().crossVectors(fingers, across).multiplyScalar(side === "L" ? 1 : -1).normalize();
      return [side, { fingers, palm, rest: frame(fingers, palm).invert(), curl: V().crossVectors(fingers, palm).normalize() }];
    }),
  ) as Record<Side, { fingers: THREE.Vector3; palm: THREE.Vector3; rest: THREE.Quaternion; curl: THREE.Vector3 }>;
  const handTurn = (side: Side, fingers: THREE.Vector3, palm: THREE.Vector3) => frame(fingers, palm).multiply(hands[side].rest);
  function grip(side: Side, amount: number, thumb = amount) {
    const { curl, fingers } = hands[side];
    for (let f = 2; f <= 5; f++) {
      for (let k = 1; k <= 3; k++) bone(`finger${f}-${k}.${side}`).quaternion.copy(bend(curl, amount * [1.15, 1.45, 0.9][k - 1] + (f - 2) * 0.03));
    }
    const s = side === "L" ? 1 : -1;
    bone(`finger1-1.${side}`).quaternion.copy(bend(fingers, s * thumb * 0.55)).multiply(bend(curl, thumb * 0.25));
    for (const k of [2, 3]) bone(`finger1-${k}.${side}`).quaternion.copy(bend(curl, thumb * 0.45));
  }

  /* The standing pose, solved once and then blended with the strides. */
  const ankle = at("foot.L");
  function stand(sway: number, amount: number) {
    SIDES.forEach((side) => {
      const s = side === "L" ? 1 : -1;
      const splay = bend(Y, s * 0.14);
      reach("leg", side, V(s * 0.105, ankle.y, ankle.z - 0.005 + s * 0.02), V(s * 0.12 + sway, 0, 1), amount);
      face(`foot.${side}`, splay, amount);
    });
  }
  const hipRest = at("root").y - 0.012;
  root.position.y = hipRest;
  stand(0, 1);
  bone("spine05").quaternion.copy(bend(X, 0.02));
  SIDES.forEach((side) => {
    const s = side === "L" ? 1 : -1;
    bone(`clavicle.${side}`).quaternion.copy(bend(Z, s * -0.06));
    const shoulder = model(`upperarm01.${side}`).place;
    const length = toward(`upperarm01.${side}`, `lowerarm01.${side}`).length() + toward(`lowerarm01.${side}`, `wrist.${side}`).length();
    reach("arm", side, shoulder.add(V(s * (avatar.bottoms === "skirt" ? 0.13 : 0.065), -length * 0.975, 0.045)), V(s * 0.5, 0, -1));
    face(`wrist.${side}`, handTurn(side, V(-s * 0.05, -1, 0.16), V(-s, -0.05, -0.25)));
  });
  const still = joints.map((joint) => joint.quaternion.clone());

  const jump = new Map<string, THREE.Quaternion>([
    ["upperleg01.L", bend(X, -0.95)], ["lowerleg01.L", bend(X, 1.25)], ["foot.L", bend(X, 0.45)],
    ["upperleg01.R", bend(X, -0.3)], ["lowerleg01.R", bend(X, 0.85)], ["foot.R", bend(X, 0.55)],
    ["spine05", bend(X, 0.12)], ["head", bend(X, -0.08)],
  ]);

  const pose = joints.map(Q);
  const mean = { walk: joints.map(Q), run: joints.map(Q) };
  for (const key of ["walk", "run"] as const) {
    mean[key].forEach((q, j) => {
      const sum = new THREE.Vector4();
      for (let i = 0; i < 16; i++) {
        const s = clips[key].joint(i / 16, j, Q());
        sum.add(new THREE.Vector4(s.x, s.y, s.z, s.w));
      }
      q.set(sum.x, sum.y, sum.z, sum.w).normalize();
    });
  }

  let time = Math.random() * 20;
  let phase = 0;
  let pace = 0;
  let air = 0;
  let raised = 0;
  let push = 0;
  let blink = 2;
  let glance = 0;
  const look = V();
  const lookTo = V();
  const temp = Q();
  const hipPath = V();

  function stride(dt: number) {
    const go = smooth(0.15, 1.1, pace);
    const run = smooth(1.9, 3.4, pace);
    // Real strides at 7 and 14 m/s would need a sprinter, so the legs turn over a
    // little slower than the ground passes and the steps get longer to make up for it.
    const beat = pace < 1.6 ? Math.max(0.55, pace / clips.walk.stride) : pace < 4 ? mix(0.96, 1.38, (pace - 1.6) / 2.4) : pace < 8 ? mix(1.38, 1.72, (pace - 4) / 4) : mix(1.72, 2.25, smooth(8, 14, pace));
    phase = (phase + dt * beat) % 1;
    const wide = 1 + smooth(3.5, 7, pace) * 0.14 + smooth(7, 14, pace) * 0.2;
    joints.forEach((joint, j) => {
      const name = rig.joints[j];
      const q = pose[j].copy(still[j]);
      if (go > 0) {
        const long = /upperleg|upperarm/.test(name) ? wide : 1;
        const from = clips.walk.joint(phase, j, Q());
        const to = clips.run.joint(phase, j, temp);
        if (long > 1) to.copy(mean.run[j].clone().slerp(to.clone(), long));
        // Neck and head keep looking ahead instead of copying the performer.
        const keep = name === "head" || name === "neck01" ? 0.45 : 1;
        q.slerp(from.slerp(to, run), go * keep);
      }
      joint.quaternion.copy(q);
    });
    hipPath.set(0, 0, 0);
    const a = clips.walk.hips(phase, V());
    a.lerp(clips.run.hips(phase, V()), run);
    root.position.set(a.x * go, mix(hipRest, a.y - 0.015, go), 0);
    if (go < 1) {
      root.position.x += Math.sin(time * 0.42) * 0.012 * (1 - go);
      stand(Math.sin(time * 0.42) * 0.05, 1 - go);
    }
    bone("root").quaternion.premultiply(bend(X, smooth(4, 14, pace) * 0.1));
    if (air > 0.001) {
      for (const [name, q] of jump) bone(name).quaternion.slerp(q, air);
      SIDES.forEach((side) => {
        const s = side === "L" ? 1 : -1;
        const { place } = model(`upperarm01.${side}`);
        reach("arm", side, place.add(V(s * 0.3, -0.12, side === "L" ? -0.12 : 0.3)), V(s * 0.6, -1, -0.5), air * 0.85);
      });
    }
    grip("L", mix(0.24, 0.62, go * mix(0.35, 1, run)), 0.35);
    grip("R", mix(0.24, 0.62, go * mix(0.35, 1, run)), 0.35);
    keepOffGround();
  }

  /** Raises the hips when a leg would push a foot through the ground. */
  function keepOffGround() {
    let low = 0;
    for (const side of SIDES) {
      const { place, turn } = model(`foot.${side}`);
      const sole = -at(`foot.${side}`).y;
      for (const z of [-0.05, 0.13]) low = Math.min(low, place.y + V(0, sole, z).applyQuaternion(turn).y);
    }
    root.position.y -= low * (1 - air);
  }

  function breathe() {
    const calm = 1 - smooth(0.2, 4, pace) * 0.4;
    const breath = Math.sin(time * 1.55) * 0.5 + 0.5;
    bone("spine03").quaternion.multiply(bend(X, -0.022 * breath * calm));
    bone("spine01").quaternion.multiply(bend(X, -0.012 * breath * calm));
    bone("head").quaternion.multiply(bend(X, 0.024 * breath * calm)).multiply(bend(Y, look.x * 0.55)).multiply(bend(X, look.y * 0.5));
    SIDES.forEach((side) => bone(`clavicle.${side}`).quaternion.multiply(bend(Z, (side === "L" ? 1 : -1) * 0.028 * breath * calm)));
  }

  function eyes(dt: number) {
    blink -= dt;
    if (blink < -0.17) blink = 1.6 + Math.random() * 4;
    glance -= dt;
    if (glance < 0) {
      glance = 0.8 + Math.random() * 3.5;
      const calm = pace < 0.3 ? 1 : 0.35;
      lookTo.set((Math.random() - 0.5) * 0.5 * calm, (Math.random() - 0.5) * 0.14 * calm, 0);
    }
    look.set(damp(look.x, lookTo.x, 7, dt), damp(look.y, lookTo.y, 7, dt), 0);
    const shut = blink < 0 ? Math.sin((-blink / 0.17) * Math.PI) : 0;
    SIDES.forEach((side) => {
      bone(`eye.${side}`).quaternion.copy(bend(Y, look.x * 0.6)).multiply(bend(X, look.y * 0.6));
      bone(`orbicularis03.${side}`).quaternion.copy(bend(X, shut * 0.62 + look.y * 0.3));
    });
  }

  function holdUmbrella() {
    const { umbrella } = props;
    umbrella.visible = raised > 0.03;
    if (!umbrella.visible) return;
    if (!props.chair) {
      const chest = model("spine01");
      const bob = V(-0.17, -0.12, 0.27).add(chest.place);
      reach("arm", "R", bob, V(-0.7, -1, -0.25), raised);
      const shaft = V(0.03, 1, 0.06 + smooth(1, 9, pace) * 0.12).normalize();
      face("wrist.R", handTurn("R", V(0.75, 0.12, 0.65), V(0.62, 0, -0.78)), raised);
      grip("R", mix(0.3, 0.98, raised), 0.9);
      umbrella.position.copy(palmOf("R", 0.035));
      umbrella.quaternion.setFromUnitVectors(Y, shaft);
    }
    umbrella.userData.open(raised);
  }
  /** The middle of a closed fist. */
  function palmOf(side: Side, out: number) {
    const { place, turn } = model(`wrist.${side}`);
    const { fingers, palm } = hands[side];
    return place.add(fingers.clone().multiplyScalar(0.085).addScaledVector(palm, out).applyQuaternion(turn));
  }

  function sweepCane() {
    const cane = props.cane!;
    const moving = smooth(0.2, 1.5, pace);
    const chest = model("spine03").place;
    // One tap for every step, on the side of the foot that is behind.
    const swing = Math.sin(phase * Math.PI * 2 + 0.4) * mix(0.03, 0.42, moving);
    const hand = V(0.05 + swing * 0.12, chest.y - 0.13, chest.z + 0.33);
    reach("arm", "L", hand, V(0.75, -1, -0.3));
    const tip = V(swing, 0.012 + (1 - Math.abs(Math.sin(phase * Math.PI * 2 + 0.4))) * 0.03 * moving, hand.z + 0.93);
    const down = tip.clone().sub(hand).normalize();
    face("wrist.L", handTurn("L", V(-0.42, -0.35, 0.85).addScaledVector(down, 0.5), V(-0.62, -0.6, -0.5)));
    grip("L", 0.92, 0.8);
    const held = palmOf("L", 0.03);
    cane.position.copy(held);
    const shaft = tip.sub(held);
    cane.userData.shaft.scale.y = shaft.length();
    cane.quaternion.setFromUnitVectors(V(0, -1, 0), shaft.normalize());
  }

  function roll(dt: number, speed: number) {
    const chair = props.chair!;
    const moving = smooth(0.1, 1.2, pace);
    push = (push + dt * mix(0.75, 1.25, smooth(2, 14, pace))) % 1;
    chair.roll(speed * dt);
    joints.forEach((joint, j) => joint.quaternion.copy(still[j]));
    const drive = push < 0.42 ? push / 0.42 : 0;
    const lean = moving * (0.12 + 0.13 * Math.sin(Math.min(1, push / 0.42) * Math.PI) + smooth(5, 14, pace) * 0.1);
    root.position.set(0, chair.seat.y, chair.seat.z);
    root.quaternion.copy(bend(X, -0.1));
    bone("spine05").quaternion.copy(bend(X, 0.05 + lean * 0.6));
    bone("spine03").quaternion.copy(bend(X, 0.06 + lean * 0.4));
    bone("spine01").quaternion.copy(bend(X, 0.05));
    bone("neck01").quaternion.copy(bend(X, -lean * 0.5));
    bone("head").quaternion.copy(bend(X, -0.04 - lean * 0.4));
    SIDES.forEach((side) => {
      const s = side === "L" ? 1 : -1;
      reach("leg", side, chair.foot.clone().multiply(V(s, 1, 1)), V(s * 0.1, 1, 0.6));
      face(`foot.${side}`, bend(Y, s * 0.06).multiply(bend(X, chair.tilt)));
      // Hands grab the rims behind the hips, drive them forward and swing back underneath.
      const back = smooth(0.42, 1, push);
      const angle = push < 0.42 ? mix(-0.42, 0.95, smooth(0, 1, drive)) : mix(0.95, -0.42, back);
      const lift = push < 0.42 ? 0 : Math.sin(back * Math.PI);
      const onRim = chair.rim(s, angle).add(V(s * (0.012 + lift * 0.05), lift * 0.02, 0));
      const lap = model(`lowerleg01.${side}`).place.lerp(model(`upperleg01.${side}`).place, 0.42).add(V(s * 0.015, 0.1, 0));
      const target = lap.lerp(onRim.add(V(s * 0.03, 0.055, -0.045)), moving);
      reach("arm", side, target, V(s * 0.75, 0.1, -1));
      const rest = handTurn(side, V(-s * 0.25, -0.22, 1), V(-s * 0.12, -1, -0.15));
      const hold = handTurn(side, V(-s * 0.12, -0.8, 0.75 - angle * 0.35), V(-s, -0.25, 0.05));
      face(`wrist.${side}`, rest.slerp(hold, moving));
      grip(side, mix(0.2, 0.62 - lift * 0.3, moving), mix(0.15, 0.4, moving));
    });
  }

  /** Spreads a limb's spin along its length, which keeps shoulders and wrists from pinching. */
  function spread() {
    SIDES.forEach((side) => {
      for (const [upper, second, end] of [["upperarm01", "upperarm02", "lowerarm01"], ["upperleg01", "upperleg02", "lowerleg01"]]) {
        const axis = toward(`${upper}.${side}`, `${end}.${side}`).normalize();
        const share = Q().slerp(twistOf(bone(`${upper}.${side}`).quaternion, axis), 0.65);
        bone(`${second}.${side}`).quaternion.copy(share);
        bone(`${upper}.${side}`).quaternion.multiply(share.invert());
      }
      const wrist = bone(`wrist.${side}`).quaternion;
      const share = Q().slerp(twistOf(wrist, toward(`lowerarm01.${side}`, `wrist.${side}`).normalize()), 0.6);
      bone(`lowerarm02.${side}`).quaternion.copy(share);
      wrist.premultiply(share.invert());
    });
  }
  const seconds = SIDES.flatMap((side) => ["upperarm02", "upperleg02", "lowerarm02"].map((name) => bone(`${name}.${side}`)));

  return {
    root,
    skeleton,
    model,
    update(dt: number, { speed, airborne, umbrella }: Motion) {
      time += dt;
      pace = damp(pace, speed, 9, dt);
      air = damp(air, airborne ? 1 : 0, airborne ? 9 : 14, dt);
      raised = damp(raised, umbrella && avatar.umbrella ? 1 : 0, 7, dt);
      for (const second of seconds) second.quaternion.identity();
      if (props.chair) roll(dt, speed);
      else stride(dt);
      eyes(dt);
      breathe();
      if (props.cane) sweepCane();
      holdUmbrella();
      spread();
    },
  };
}
export type Body = ReturnType<typeof makeBody>;
