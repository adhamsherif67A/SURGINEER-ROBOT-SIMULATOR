import { Object3D, Quaternion, Vector3 } from 'three';

const [HOLD, WAY, TURN, NOW] = [new Vector3(), new Vector3(), new Vector3(), new Quaternion()];
const DAMPING = 1e-6; // keeps the arm calm near poses where it loses a direction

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

  /**
   * Turns the given joints until the tool stands at a place with a turn, both in the room. Returns whether it got there.
   * rest: joint values the arm leans to where it has a choice, as an arm with 7 joints does. If it cannot reach, it goes back.
   */
  reach(tool, place, turn, names, rest = null) {
    const before = names.map((name) => this.get(name));
    for (let round = 0; round < 40; round++) {
      tool.updateWorldMatrix(true, false);
      HOLD.setFromMatrixPosition(tool.matrixWorld);
      tool.getWorldQuaternion(NOW).invert().premultiply(turn);
      const sign = NOW.w < 0 ? -1 : 1;
      WAY.subVectors(place, HOLD);
      TURN.set(NOW.x, NOW.y, NOW.z).multiplyScalar(2 * sign);
      if (WAY.length() < 1e-6 && TURN.length() < 1e-5) return true; // finer than the smallest step of a slow hand
      const columns = names.map((name) => { // what each joint does to the tool
        const { link, axis } = this.joints[name];
        const spin = axis.clone().transformDirection(link.matrixWorld);
        const arm = new Vector3().setFromMatrixPosition(link.matrixWorld).sub(HOLD).negate();
        return [...new Vector3().crossVectors(spin, arm).toArray(), ...spin.toArray()];
      });
      const lean = names.map((name, i) => (rest ? 0.05 * (rest[i] - this.get(name)) : 0));
      const error = [...WAY.toArray(), ...TURN.toArray()].map((e, r) => e - columns.reduce((sum, c, i) => sum + c[r] * lean[i], 0));
      const square = error.map((_, r) => error.map((__, s) => columns.reduce((sum, c) => sum + c[r] * c[s], r === s ? DAMPING : 0)));
      const pull = solve(square, error);
      names.forEach((name, i) => {
        const step = lean[i] + columns[i].reduce((sum, v, r) => sum + v * pull[r], 0);
        this.set(name, this.get(name) + Math.min(0.15, Math.max(-0.15, step)));
      });
    }
    names.forEach((name, i) => this.set(name, before[i]));
    return false;
  }

  /** Goes to a far place on a straight way, so an arm with 7 joints ends in a natural pose. Returns whether it got there. */
  travel(tool, place, turn, names, rest) {
    tool.updateWorldMatrix(true, false);
    const [from, start] = [new Vector3().setFromMatrixPosition(tool.matrixWorld), tool.getWorldQuaternion(new Quaternion())];
    for (let i = 1; i <= 40; i++) if (!this.reach(tool, from.clone().lerp(place, i / 40), start.clone().slerp(turn, i / 40), names, rest)) return false;
    return true;
  }

  /** scene: from public/lab/<name>.glb, one node for each link. */
  attach(scene) { for (const shape of [...scene.children]) this.links[shape.name].add(shape); }
}

/** Solves square * x = right by elimination. */
function solve(square, right) {
  const rows = square.map((row, i) => [...row, right[i]]);
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(rows[r][i]) > Math.abs(rows[best][i])) best = r;
    [rows[i], rows[best]] = [rows[best], rows[i]];
    for (let r = i + 1; r < n; r++) {
      const share = rows[r][i] / rows[i][i];
      for (let c = i; c <= n; c++) rows[r][c] -= share * rows[i][c];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (rows[i][n] - rows[i].reduce((sum, v, c) => (c > i && c < n ? sum + v * x[c] : sum), 0)) / rows[i][i];
  return x;
}
