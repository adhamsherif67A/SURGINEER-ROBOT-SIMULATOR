// The briefing of a lab task: the robot in the studio, with the names of its parts. A chosen part lights up and moves.
import { MathUtils } from 'three';
import { lastLine } from './attempts.js';
import { LAB_PARTS } from './lab-parts.js';
import { Labels } from './labels.js';
import { Studio, still } from './studio.js';
import { tabs } from './tabs.js';

const $ = (id) => document.getElementById(id);
const degrees = (v) => `${Math.round(MathUtils.radToDeg(v))}°`;
const SWING = 0.4; // radians to each side, less near a limit. Ours

export class LabIntro {
  #tab = 'overview';

  /** task: the name for saved results and in LAB_PARTS. from: where the robot is seen from. */
  constructor({ task, robot, from, environment }) {
    this.robot = robot;
    this.studio = new Studio(environment, robot.root, from, true);
    $('last-attempt').textContent = lastLine(task);
    const [name, facts] = [$('part-name').innerHTML, $('part-text').innerHTML];
    this.labels = new Labels({
      parts: LAB_PARTS[task], root: robot.root, studio: this.studio,
      change: (part) => {
        if (!part) { $('part-name').innerHTML = name; $('part-text').innerHTML = facts; return; }
        const joint = part.number && robot.joints[part.joints[0]];
        $('part-name').textContent = part.name;
        $('part-text').textContent = part.text + (joint ? ` Joint ${part.number}. Range: ${degrees(joint.lower)} to ${degrees(joint.upper)}. Top speed: ${degrees(joint.velocity)} per second.` : '');
      },
    });
    this.home = new Map(LAB_PARTS[task].flatMap((p) => p.joints ?? []).map((joint) => [joint, robot.get(joint)]));
    tabs((tab) => {
      this.#tab = tab;
      $('stage').hidden = !this.#named;
      this.labels.choose(null);
    })('overview');
  }

  get open() { return !$('intro').hidden; }
  /** True while the parts carry their names. */
  get #named() { return this.#tab === 'robot'; }

  /** Ends the briefing. The robot is as it was before. */
  close() {
    this.labels.choose(null);
    for (const [joint, value] of this.home) this.robot.set(joint, value);
    $('intro').hidden = $('stage').hidden = true;
  }

  /** paint: draws a scene with a camera. */
  render(paint, now, dt) {
    const { robot, studio, labels } = this;
    for (const [joint, home] of this.home) {
      const { lower, upper } = robot.joints[joint];
      let goal = home;
      if (!still.matches && labels.chosen?.joints?.includes(joint)) {
        const [low, high] = [Math.max(lower ?? -Infinity, home - SWING), Math.min(upper ?? Infinity, home + SWING)];
        goal = (low + high) / 2 + ((high - low) / 2) * Math.sin((now - labels.since) / 700);
      }
      robot.set(joint, MathUtils.damp(robot.get(joint), goal, 6, dt));
    }
    studio.scene.updateMatrixWorld(true);
    const side = this.#named ? Math.min(150, Studio.area().w * 0.28) : 0; // room for the names
    const area = studio.aim(now, dt, { side, hold: this.#named });
    paint(studio.scene, studio.camera);
    if (this.#named) labels.place(area);
  }
}
