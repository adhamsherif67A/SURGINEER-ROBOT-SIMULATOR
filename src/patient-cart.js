import { Group, Vector3 } from 'three';
import { RobotArm } from './robot-arm.js';

/** The Si patient cart: the setup arms, and the camera arm and three instrument arms they carry. */
export class PatientCart {
  constructor(specs, instruments = { PSM1: 'hook', PSM2: 'maryland', PSM3: null }) {
    this.root = new Group();
    this.setup = new RobotArm(specs.setup);
    this.setup.root.rotation.x = -Math.PI / 2; // the source uses Z as up, three.js uses Y
    this.root.add(this.setup.root);
    this.arms = { ECM: new RobotArm(specs.ecm) };
    for (const [name, instrument] of Object.entries(instruments)) {
      // An arm without an instrument keeps its carriage and drops everything from the housing on.
      const joints = specs[instrument ?? 'hook'];
      this.arms[name] = new RobotArm(instrument ? joints : joints.slice(0, joints.findIndex((j) => j.name.endsWith('housing_fixed'))));
    }
    for (const [name, arm] of Object.entries(this.arms)) this.setup.links[`SUJ_${name}_RCM`].add(arm.root);
  }

  attachMeshes(library) {
    this.setup.attachMeshes(library);
    for (const arm of Object.values(this.arms)) arm.attachMeshes(library);
  }

  /**
   * Moves a setup arm so the remote centre sits on a port.
   * port: world position. heading: world direction (x, z) from the arm towards the patient's far side.
   * bend: 1 or -1, which way the elbow folds. Returns the distance left, in metres.
   */
  dock(name, port, heading, bend = 1) {
    const joint = (i) => `SUJ_${name}_J${i}`;
    const setup = this.setup;
    this.root.updateMatrixWorld(true);
    const goal = setup.root.worldToLocal(port.clone());
    const way = setup.root.worldToLocal(port.clone().add(heading)).sub(goal);
    const turn = Math.atan2(way.y, way.x);

    // Read the link lengths from the arm itself, laid out straight.
    for (const i of [0, 1, 2, 3]) setup.set(joint(i), 0);
    const at = (link) => setup.root.worldToLocal(setup.worldPosition(link));
    const [shoulder, elbow, wrist, centre] = ['L1', 'L2', 'L3', 'RCM'].map((l) => at(`SUJ_${name}_${l}`));
    const flat = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    const [upper, fore, hand] = [flat(shoulder, elbow), flat(elbow, wrist), flat(wrist, centre)];
    const base = Math.atan2(elbow.y - shoulder.y, elbow.x - shoulder.x);

    const x = goal.x - hand * Math.cos(turn) - shoulder.x;
    const y = goal.y - hand * Math.sin(turn) - shoulder.y;
    const cos = (x * x + y * y - upper * upper - fore * fore) / (2 * upper * fore);
    const fold = bend * Math.acos(Math.min(1, Math.max(-1, cos)));
    const lift = Math.atan2(y, x) - Math.atan2(fore * Math.sin(fold), upper + fore * Math.cos(fold));
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    setup.set(joint(0), goal.z - centre.z);
    setup.set(joint(1), wrap(lift - base));
    setup.set(joint(2), fold);
    setup.set(joint(3), wrap(turn - lift - fold));
    return setup.worldPosition(`SUJ_${name}_RCM`, new Vector3()).distanceTo(port);
  }
}
