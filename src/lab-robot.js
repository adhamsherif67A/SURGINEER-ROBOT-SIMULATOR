import { Object3D, Quaternion, Vector3 } from 'three';

/** Rest poses, in radians and metres, in the order of the joints. Panda and YuMi: the ready pose often used for them. UR3e: ours. */
export const READY = {
  panda: { joint1: 0, joint2: -Math.PI / 4, joint3: 0, joint4: -3 * Math.PI / 4, joint5: 0, joint6: Math.PI / 2, joint7: Math.PI / 4, finger_joint1: 0.04, finger_joint2: 0.04 },
  ur3e: { shoulder_pan: 0, shoulder_lift: -1.9, elbow: 1.9, wrist_1: -1.57, wrist_2: -1.57, wrist_3: 0 },
  yumi: Object.fromEntries(['l', 'r'].flatMap((side) => [[1, 0], [2, -130], [7, side === 'l' ? 135 : -135], [3, 30], [4, 0], [5, 40], [6, 0]]
    .map(([n, degrees]) => [`yumi_joint_${n}_${side}`, degrees * Math.PI / 180]))),
};
// The Robotiq gripper: when its two drivers turn, these turn with them, so the finger pads stay parallel. From its linkage.
const DRIVERS = ['left_driver_joint', 'right_driver_joint', 'left_spring_link_joint', 'right_spring_link_joint', 'left_follower', 'right_follower_joint'];

/** A robot from lab-robots.json. The descriptions count z upwards, so root is turned to the room's y. */
export class LabRobot {
  joints = {};
  links = {};

  constructor(name, spec) {
    this.root = new Object3D();
    this.root.rotation.x = -Math.PI / 2;
    for (const { name: part, parent, xyz, quat, joint } of spec) {
      const link = new Object3D();
      link.name = part;
      link.position.fromArray(xyz);
      link.quaternion.fromArray(quat);
      (this.links[parent] ?? this.root).add(link);
      this.links[part] = link;
      if (joint) this.joints[joint.name] = { ...joint, link, value: 0, axis: new Vector3(...joint.axis), at: link.position.clone(), turn: link.quaternion.clone() };
    }
    for (const [joint, value] of Object.entries(READY[name])) this.set(joint, value);
  }

  get(name) { return this.joints[name].value; }

  /** Moves a joint, held within its limits. Returns the value it reached. */
  set(name, value) {
    const joint = this.joints[name];
    joint.value = Math.min(joint.upper ?? Infinity, Math.max(joint.lower ?? -Infinity, value));
    if (joint.type === 'prismatic') joint.link.position.copy(joint.axis).multiplyScalar(joint.value).applyQuaternion(joint.turn).add(joint.at);
    else joint.link.quaternion.copy(joint.turn).multiply(new Quaternion().setFromAxisAngle(joint.axis, joint.value));
    for (const [other, { mimic }] of Object.entries(this.joints)) if (mimic === name) this.set(other, joint.value);
    return joint.value;
  }

  /** The Robotiq gripper, 0 open to 0.8 closed. */
  close(turn) { for (const name of DRIVERS) this.set(name, turn); }

  /** Place of a link in the room. */
  place(link, out = new Vector3()) {
    this.links[link].updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.links[link].matrixWorld);
  }

  /** scene: from public/lab/<name>.glb, one node for each link. */
  attach(scene) { for (const shape of [...scene.children]) this.links[shape.name].add(shape); }
}
