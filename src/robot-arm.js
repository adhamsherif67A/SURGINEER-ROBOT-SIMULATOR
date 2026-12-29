import { Euler, Matrix3, Matrix4, Object3D, Quaternion, Vector3 } from 'three';

/** Joints the learner drives, in order along the arm. */
export const DRIVEN = ['yaw', 'pitch', 'insertion', 'roll', 'wrist_pitch', 'wrist_yaw', 'jaw'];
const PLACING = ['yaw', 'pitch', 'insertion']; // the three that place the tip

/** A chain of joints from robot-joints.json. Lengths in metres, angles in radians. */
export class RobotArm {
  constructor(joints) {
    this.root = new Object3D();
    this.prefix = joints[0].child.split('_')[0]; // PSM1 or ECM
    this.tipLink = `${this.prefix}_${this.prefix === 'ECM' ? 'tip' : 'tool_tip'}_link`;
    this.links = {};
    this.joints = {};
    for (const spec of joints) {
      const parent = this.links[spec.parent] ?? this.root;
      const link = new Object3D();
      link.name = spec.child;
      link.position.fromArray(spec.xyz);
      link.quaternion.setFromEuler(new Euler(...spec.rpy, 'ZYX')); // the source's roll-pitch-yaw order
      parent.add(link);
      this.links[spec.child] = link;
      this.joints[spec.name] = {
        ...spec,
        link,
        value: 0,
        restPosition: link.position.clone(),
        restTurn: link.quaternion.clone(),
        direction: new Vector3(...(spec.axis ?? [0, 0, 1])),
      };
    }
    this.followers = Object.values(this.joints).filter((j) => j.mimic);
    this.root.updateMatrixWorld(true);
  }

  has(name) {
    return name in this.joints && this.joints[name].type !== 'fixed';
  }

  get(name) {
    return this.joints[name].value;
  }

  /** Moves a joint, held within its limits. Returns the value it reached. */
  set(name, value) {
    const joint = this.joints[name];
    joint.value = Math.min(joint.limit[1], Math.max(joint.limit[0], value));
    this.#place(joint);
    for (const follower of this.followers) {
      if (follower.mimic.joint !== name) continue;
      follower.value = joint.value * follower.mimic.multiplier + follower.mimic.offset;
      this.#place(follower);
    }
    return joint.value;
  }

  #place({ link, type, value, direction, restPosition, restTurn }) {
    if (type === 'prismatic') {
      link.position.copy(direction).multiplyScalar(value).applyQuaternion(restTurn).add(restPosition);
    } else {
      link.quaternion.setFromAxisAngle(direction, value).premultiply(restTurn);
    }
  }

  worldPosition(linkName, out = new Vector3()) {
    this.links[linkName].updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.links[linkName].matrixWorld);
  }

  tipPosition(out) {
    return this.worldPosition(this.tipLink, out);
  }

  /** Distance from the shaft's centre line to the remote centre, in metres. */
  remoteCentreError() {
    const centre = this.worldPosition(`${this.prefix}_RCM_link`);
    const shaft = this.worldPosition(`${this.prefix}_adaptor_link`);
    const along = new Vector3().setFromMatrixColumn(this.links[`${this.prefix}_adaptor_link`].matrixWorld, 2).normalize();
    const offset = centre.sub(shaft);
    return offset.addScaledVector(along, -offset.dot(along)).length();
  }

  /** How far the tip is past the remote centre, along the shaft, in metres. */
  tipDepth() {
    const along = new Vector3().setFromMatrixColumn(this.links[`${this.prefix}_adaptor_link`].matrixWorld, 2).normalize();
    return this.tipPosition().sub(this.worldPosition(`${this.prefix}_RCM_link`)).dot(along);
  }

  /** Moves the tip by a small world-space step, using yaw, pitch and insertion. */
  moveTip(step) {
    const start = this.tipPosition();
    const nudge = 1e-4;
    const columns = PLACING.map((name) => {
      const value = this.get(name);
      const sign = value + nudge > this.joints[name].limit[1] ? -1 : 1; // stay inside the limit while measuring
      this.set(name, value + sign * nudge);
      const change = this.tipPosition().sub(start).divideScalar(sign * nudge);
      this.set(name, value);
      return change;
    });
    // Damped least squares: near the entry point, where yaw and pitch barely move the tip, it slows down instead of jumping.
    const j = new Matrix3().set(
      columns[0].x, columns[1].x, columns[2].x,
      columns[0].y, columns[1].y, columns[2].y,
      columns[0].z, columns[1].z, columns[2].z,
    );
    const jt = j.clone().transpose();
    const square = jt.clone().multiply(j);
    for (const i of [0, 4, 8]) square.elements[i] += 1e-5;
    const change = step.clone().applyMatrix3(jt).applyMatrix3(square.invert());
    PLACING.forEach((name, i) => this.set(name, this.get(name) + change.getComponent(i)));
  }

  /** Aims the shaft so the tip goes to a world position, as far as the limits allow. Returns the distance left. */
  reach(target) {
    for (let i = 0; i < 300; i++) {
      const step = target.clone().sub(this.tipPosition());
      if (step.length() < 1e-4) break;
      this.moveTip(step.clampLength(0, 0.01));
    }
    return this.tipPosition().distanceTo(target);
  }

  /** Hangs the meshes of robot.glb on the links. */
  attachMeshes(library) {
    for (const { link, visuals } of Object.values(this.joints)) {
      for (const visual of visuals) {
        if (!visual.mesh) continue;
        const model = library.get(visual.mesh).clone();
        model.applyMatrix4(new Matrix4().compose(
          new Vector3(...visual.xyz),
          new Quaternion().setFromEuler(new Euler(...visual.rpy, 'ZYX')),
          new Vector3(...visual.scale),
        ));
        link.add(model);
      }
    }
  }
}
