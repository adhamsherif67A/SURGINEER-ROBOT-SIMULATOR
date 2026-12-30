// The briefing of a lab task: the robot in the studio, and a list of its joints that move when chosen.
import { MathUtils } from 'three';
import { lastLine } from './attempts.js';
import { Studio, still, tabs } from './studio.js';

const $ = (id) => document.getElementById(id);
const degrees = (v) => `${Math.round(MathUtils.radToDeg(v))}°`;
const SWING = 0.4; // radians to each side, less near a limit. Ours

export class LabIntro {
  joint = null; // the name of the one that moves
  #since = 0;

  /** task: the name for saved results. arm: { joints, first } the joints to show and their first pose. from: where the robot is seen from. */
  constructor({ task, robot, arm, from, environment }) {
    Object.assign(this, { robot, arm });
    this.studio = new Studio(environment, robot.root, from, true);
    $('last-attempt').textContent = lastLine(task);
    this.buttons = arm.joints.map((name, i) => {
      const { lower, upper, velocity } = robot.joints[name];
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: `Joint ${i + 1}` });
      button.onclick = () => this.#choose(this.joint === name ? null : name);
      const row = $('joint-list').insertRow();
      row.insertCell().append(button);
      row.insertCell().textContent = `${degrees(lower)} to ${degrees(upper)}`;
      row.insertCell().textContent = `${degrees(velocity)} per second`;
      return { name, button };
    });
    tabs(() => this.#choose(null))('overview');
  }

  #choose(name) {
    this.joint = name;
    this.#since = performance.now();
    for (const b of this.buttons) b.button.setAttribute('aria-pressed', b.name === name);
  }

  get open() { return !$('intro').hidden; }

  /** paint: draws a scene with a camera. */
  render(paint, now, dt) {
    const { robot, arm, studio } = this;
    arm.joints.forEach((name, i) => {
      const { lower, upper } = robot.joints[name];
      const middle = arm.first[i];
      const swing = still.matches || name !== this.joint ? 0 : Math.min(SWING, middle - lower, upper - middle) * Math.sin((now - this.#since) / 700);
      robot.set(name, MathUtils.damp(robot.get(name), middle + swing, 6, dt));
    });
    studio.scene.updateMatrixWorld(true);
    studio.aim(now, dt, { hold: this.joint !== null });
    paint(studio.scene, studio.camera);
  }
}
