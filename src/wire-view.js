// What the wire task looks like: the bent wire on its stand, the ring in the robot's hand, the buzzer box, and red marks where the ring touched.
import { CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Object3D, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import { Cable } from './cart-details.js';
import { block, material, solid } from './lab-scene.js';
import { RING, WIRE } from './wire-task.js';

export const HOLD = 0.1034; // from the hand to the point between the fingertips, in franka_ros
const DROP = 0.1; // from there down to the ring's middle

export class WireView {
  constructor(robot, wire) {
    this.root = new Group();
    this.wire = wire;
    const copper = material('copper', '#e0935f', 0.3, 1);
    const brass = material('brass', '#c9a24e', 0.32, 1);
    const steel = material('metal', '#d6dadd', 0.25, 1);
    const black = material('darkPlastic', '#16191b', 0.6);
    const wood = material('base', '#3b2a20', 0.5);
    const add = (...args) => { const m = solid(...args); this.root.add(m); return m; };

    // The wire. Black sleeves on both ends do not conduct.
    const { points } = wire;
    const tube = (from, to, radius, look) => {
      const line = points.slice(from, to).filter((_, i, all) => i % 4 === 0 || i === all.length - 1);
      this.root.add(solid(new TubeGeometry(new CatmullRomCurve3(line), line.length * 2, radius, 16), look));
    };
    const sleeve = points.findIndex((_, i) => wire.s(i) >= 0);
    tube(0, points.length, WIRE.thick / 2, copper);
    tube(0, sleeve + 1, WIRE.thick / 2 + 0.0004, black);
    tube(points.length - sleeve - 1, points.length, WIRE.thick / 2 + 0.0004, black);
    const [first, last] = [points[0], points.at(-1)];
    const middle = first.clone().lerp(last, 0.5);
    add(block(0.1, 0.022, first.distanceTo(last) + 0.08, 0.005), wood, middle.x, 0.011, middle.z);
    for (const p of [first, last]) {
      add(new CylinderGeometry(0.0035, 0.0035, p.y - 0.018, 24), brass, p.x, 0.022 + (p.y - 0.018) / 2, p.z);
      add(new CylinderGeometry(0.009, 0.0105, 0.007, 32), brass, p.x, 0.0255, p.z);
      add(new SphereGeometry(0.0055, 24, 16), brass, p.x, p.y, p.z);
    }

    // The ring, held in the fingers. The tool's middle is the ring's middle, and the wire goes through along its y.
    this.tool = new Object3D();
    this.tool.position.z = HOLD + DROP;
    robot.links.hand.add(this.tool);
    const reach = (RING.opening + RING.thick) / 2;
    const hold = (geometry, look, z) => { const m = solid(geometry, look, 0, 0, z); this.tool.add(m); return m; };
    hold(new TorusGeometry(reach, RING.thick / 2, 18, 72).rotateX(Math.PI / 2), steel, 0);
    const stem = DROP - 0.024 - reach;
    hold(new CylinderGeometry(RING.thick / 2, RING.thick / 2, stem, 18).rotateX(Math.PI / 2), steel, -reach - stem / 2);
    hold(block(0.018, 0.016, 0.052, 0.003), black, -DROP);
    hold(new CylinderGeometry(0.0045, 0.0065, 0.008, 24).rotateX(Math.PI / 2), brass, -DROP + 0.029);
    for (const joint of ['finger_joint1', 'finger_joint2']) robot.set(joint, 0.008); // half the handle

    // The buzzer box and its leads.
    const box = new Group();
    box.position.set(0.37, 0, 0.17);
    box.rotation.y = -0.4;
    box.add(solid(block(0.085, 0.045, 0.12, 0.006), black, 0, 0.0225, 0));
    box.add(solid(new CylinderGeometry(0.0065, 0.0075, 0.004, 28), steel, 0.018, 0.0465, -0.03));
    this.lamp = new Mesh(new SphereGeometry(0.005, 20, 14), new MeshBasicMaterial({ color: '#3a0c0a' }));
    this.lamp.position.set(0.018, 0.049, -0.03);
    box.add(this.lamp);
    for (let i = 0; i < 5; i++) box.add(solid(block(0.03, 0.0008, 0.0022, 0.0003), steel, 0.012, 0.0453, 0.005 + i * 0.007));
    this.root.add(box);
    const post = new Object3D();
    post.position.set(first.x, 0.03, first.z);
    this.root.add(post);
    const on = (link, ...at) => ({ link, at });
    this.cables = [
      new Cable([on(post, 0, 0.002, 0), on(post, -0.03, 0.014, 0.004), on(box, 0.06, 0.036, -0.02), on(box, 0.04, 0.026, -0.02)], 0.0014, '#a3261c'),
      new Cable([on(this.tool, 0, 0, -DROP - 0.024), on(robot.links.hand, -0.03, 0, 0.08), on(robot.links.hand, -0.06, 0.05, 0.04), 0.02, on(box, -0.03, 0.09, -0.03), on(box, -0.03, 0.043, -0.03)], 0.0014, '#1a1d1f'),
    ];
    for (const c of this.cables) this.root.add(c.mesh);
    // The AI's ring in a race, without an arm.
    this.ghost = new Mesh(new TorusGeometry(reach, RING.thick / 2, 14, 60).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: '#a5e3ea', transparent: true, opacity: 0.6 }));
    this.ghost.visible = false;
    this.root.add(this.ghost);
    this.marks = new Group();
    this.root.add(this.marks);
    this.markLook = new MeshBasicMaterial({ color: '#ff4a36' });
  }

  update(touching) {
    this.lamp.material.color.set(touching ? '#ff3b28' : '#3a0c0a').multiplyScalar(touching ? 4 : 1);
    for (const c of this.cables) c.update();
  }

  /** Shows the places on the wire that were touched. marks: numbers of points. */
  showMarks(marks) {
    this.marks.clear();
    for (const i of marks) {
      const mark = new Mesh(new CylinderGeometry(WIRE.thick / 2 + 0.0003, WIRE.thick / 2 + 0.0003, 0.0025, 16), this.markLook);
      const { points } = this.wire;
      mark.position.copy(points[i]);
      mark.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), points[Math.min(points.length - 1, i + 2)].clone().sub(points[Math.max(0, i - 2)]).normalize());
      this.marks.add(mark);
    }
  }
}
