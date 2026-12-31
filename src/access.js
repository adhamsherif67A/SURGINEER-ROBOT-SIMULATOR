// The rules of phase 1, access. No 3D here. Steps, places and mistakes follow STEPS.md; what is only our choice says so there.
import { HELPER, PORTS } from './theatre-layout.js';

const NAVEL = PORTS.ECM;
const off = (p) => [p.x - NAVEL.x, p.z - NAVEL.z];
/** Where each port belongs, in metres from the navel: towards his right, towards his head. */
export const PLACES = { camera: [0, 0], hook: off(PORTS.PSM1), maryland: off(PORTS.PSM2), helper: off(HELPER) };
export const LINES = { hook: 'left mid-clavicular line', maryland: 'right anterior axillary line', helper: 'left anterior axillary line' };
export const GAS = { low: 12, high: 15, needed: 10 }; // mmHg. 12 in PMC10201064, 12 to 15 in PMC10257706. needed: ours
const NEAR = 0.025; // ours: how close to its place a port must be
const SEEN = 0.045; // ours: how close to the middle of the picture counts as in view
const CUT = [0.012, 0.035]; // ours, around the 2 cm in PMC11782402
export const LAYERS = ['skin', 'fat', 'fascia', 'peritoneum'];

export const STEPS = [
  { id: 'position', name: 'Position checked', tool: 'check', hint: 'Check the patient before you touch the knife.' },
  { id: 'opened', name: 'Navel opened', tool: 'knife', hint: 'Draw a cut of about 2 cm with the knife at the navel. Then open the layers one by one with the retractors.' },
  { id: 'cameraPort', name: 'Camera port in', tool: 'port', hint: 'Put a port into the opening at the navel.' },
  { id: 'gas', name: 'Abdomen filled', tool: 'gas', hint: 'Set the gas to 12 mmHg and start it.' },
  { id: 'looked', name: 'Looked inside', tool: 'pause', hint: 'Put the camera through the port at the navel. Then pause and look for injuries.' },
  { id: 'ports', name: 'Other ports in', tool: 'port', hint: 'Point the camera at a pen mark first, so you see the port come in. Then place the port. There are three.' },
  { id: 'tilt', name: 'Table tilted', tool: 'tilt', hint: 'Tilt the table: head up, right side up.' },
  { id: 'docked', name: 'Robot docked', tool: 'dock', hint: 'Dock the robot over the patient\'s right shoulder.' },
  { id: 'instruments', name: 'Instruments in', tool: 'endoscope', hint: 'Insert the endoscope first. Then insert the hook and the Maryland while you watch.' },
];

export class Access {
  checked = false;
  cut = null; // [x, z, length], once the skin is open
  layer = 0; // how many of LAYERS are open
  gas = 0;
  scope = null; // where the hand-held camera points, [x, z]
  looked = false;
  ports = { camera: false, hook: false, maryland: false, helper: false };
  tilt = { head: null, side: null }; // up or down; right or left
  docked = false;
  inside = { endoscope: false, hook: false, maryland: false };
  mistakes = []; // { step, text, critical }
  hints = []; // { step, text, show }, each one the learner asked for

  get done() {
    const all = (o) => Object.values(o).every(Boolean);
    return {
      position: this.checked,
      opened: this.layer === LAYERS.length,
      cameraPort: this.ports.camera,
      gas: this.gas >= GAS.low && this.gas <= GAS.high,
      looked: this.looked,
      ports: all(this.ports),
      tilt: this.tilt.head === 'up' && this.tilt.side === 'right',
      docked: this.docked,
      instruments: all(this.inside),
    };
  }

  /** The first step that is not done, or undefined when the phase is finished. */
  get next() {
    const { done } = this;
    return STEPS.find((s) => !done[s.id]);
  }

  get critical() { return this.mistakes.some((m) => m.critical); }

  #good(text, more) { return { kind: 'good', text, ...more }; }
  #wrong(step, text, more) {
    const critical = Boolean(more?.critical);
    this.mistakes.push({ step, text, critical });
    return { kind: critical ? 'critical' : 'mistake', text, ...more };
  }

  check() {
    this.checked = true;
    return this.#good('He lies on his back, asleep and covered.');
  }

  /** from, to: [x, z] of the stroke. */
  knife(from, to) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const wound = [...middle, length];
    if (length < 0.004) return { kind: 'note', text: 'Hold {the button|Cross} and draw the knife over the skin.' };
    if (Math.hypot(...middle) > NEAR) return this.#wrong('opened', 'This cut is not needed. The first opening is at the navel.', { wound });
    if (this.layer > 2) return this.#wrong('opened', 'The knife went through the last thin layer without a view. The bowel is injured.', { critical: true, at: middle, wound });
    if (this.layer) return this.#wrong('opened', 'The skin is already open. Go deeper with the retractors, so you see each layer.', { wound });
    if (length < CUT[0]) return this.#wrong('opened', 'Too short for the port. Cut again, about 2 cm.', { wound });
    this.cut = wound;
    this.layer = 1;
    if (!this.checked) return this.#wrong('opened', 'You cut before you checked the patient.', { wound: null });
    if (length > CUT[1]) return this.#wrong('opened', 'Longer than needed. About 2 cm is enough.', { wound: null });
    return this.#good('The skin is open. Now go through the layers under sight.');
  }

  spread(at) {
    if (!this.layer) return this.#wrong('opened', 'There is no opening here yet.');
    if (Math.hypot(...at) > NEAR) return { kind: 'note', text: 'Use the retractors in the cut at the navel.' };
    if (this.layer === LAYERS.length) return { kind: 'note', text: 'All layers are open.' };
    this.layer += 1;
    return this.#good(['The fat is held apart. You see the white fascia.', 'The fascia is open. One thin layer is left.', 'The peritoneum is open. The way in is clear.'][this.layer - 2]);
  }

  port(at) {
    const distance = ([x, z]) => Math.hypot(at[0] - x, at[1] - z);
    if (!this.ports.camera) {
      if (distance(PLACES.camera) > NEAR) return this.#wrong('cameraPort', 'The first port goes in at the navel, through the open cut.');
      if (this.layer < LAYERS.length) return this.#wrong('cameraPort', 'The way in is not open yet. Do not force the port.');
      this.ports.camera = true;
      return this.#good('The camera port is in.', { port: 'camera' });
    }
    if (this.docked) return this.#wrong('ports', 'The robot is docked. The ports go in before that.');
    const [name, far] = ['hook', 'maryland', 'helper'].filter((n) => !this.ports[n]).map((n) => [n, distance(PLACES[n])]).sort((a, b) => a[1] - b[1])[0] ?? [];
    if (!name) return { kind: 'note', text: 'All four ports are in.' };
    if (far > NEAR) return this.#wrong('ports', 'No port belongs here. Follow the pen marks on the skin.', { wound: [...at, 0.008] });
    if (this.gas < GAS.needed) return this.#wrong('ports', 'Without enough gas, the wall lies on the bowel. Fill the abdomen first.');
    this.ports[name] = true;
    const placed = { port: name };
    if (!this.scope || Math.hypot(at[0] - this.scope[0], at[1] - this.scope[1]) > SEEN) {
      return this.#wrong('ports', 'The port went in out of view. The bowel is injured.', { ...placed, critical: true, at });
    }
    if (!this.looked) return this.#wrong('ports', 'The port is in, but you did not pause and look around first.', placed);
    return this.#good(`The port is in, on the ${LINES[name]}.`, placed);
  }

  setGas(pressure) {
    if (!this.ports.camera) return this.#wrong('gas', 'The gas flows through the camera port. Place that first.');
    this.gas = pressure;
    if (pressure > GAS.high) return this.#wrong('gas', `${pressure} mmHg is too high. The papers use 12 to 15. Lower it, then press Start gas again.`);
    if (pressure < GAS.low) return { kind: 'note', text: `${pressure} mmHg is not enough. The papers use 12 to 15. Raise it, then press Start gas again.` };
    return this.#good(`The abdomen is filled to ${pressure} mmHg.`);
  }

  /** Puts the hand-held camera in, or points it at a place on the wall. */
  look(at) {
    if (this.docked) return { kind: 'note', text: 'The robot holds the camera now. Insert the endoscope.' };
    if (!this.ports.camera) return this.#wrong('looked', 'The camera needs a port at the navel first.');
    if (this.gas < GAS.needed) return this.#wrong('looked', 'You see nothing: the wall lies on the lens. Fill the abdomen first.');
    if (!this.scope) {
      this.scope = [0.03, 0.1];
      return this.#good('The camera is in. {Click|Press Cross} on the skin to point it at that place.');
    }
    this.scope = [...at];
    return { kind: 'note', text: 'The camera points there.' };
  }

  pause() {
    if (!this.scope) return { kind: 'note', text: 'Pausing is always fine. Look inside with the camera, then pause again.' };
    this.looked = true;
    return this.critical ? { kind: 'note', text: 'You see the injury. In a real operation you would stop and ask for help. Here you may go on.' } : this.#good('You looked around. No injury is seen.');
  }

  setTilt(part, way) {
    if (this.docked) return this.#wrong('tilt', 'The robot holds the ports. The table must not move now.');
    this.tilt[part] = way;
    const right = { head: 'up', side: 'right' }[part] === way;
    return right ? this.#good(part === 'head' ? 'The head is up.' : 'The right side is up.') : this.#wrong('tilt', 'Wrong way. The papers use head up, right side up.');
  }

  dock() {
    if (this.docked) return { kind: 'note', text: 'The robot is docked.' };
    const { done } = this;
    if (!done.ports) {
      const missing = Object.values(this.ports).filter((p) => !p).length;
      return this.#wrong('docked', `The arms hold on to the ports, and ${missing} of the 4 ports ${missing === 1 ? 'is' : 'are'} not in yet. Place them on the pen marks first.`);
    }
    if (!done.tilt) return this.#wrong('docked', 'Tilt the table first. It cannot move once the robot is docked.');
    this.docked = true;
    this.scope = null;
    return this.#good('The robot is docked over his right shoulder.', { dock: true });
  }

  insert(tool, at) {
    if (!this.docked) return this.#wrong('instruments', 'The robot is not docked yet.');
    if (this.inside[tool]) return { kind: 'note', text: 'That one is in.' };
    const place = PLACES[tool === 'endoscope' ? 'camera' : tool];
    const nearest = Object.keys(PLACES).sort((a, b) => Math.hypot(at[0] - PLACES[a][0], at[1] - PLACES[a][1]) - Math.hypot(at[0] - PLACES[b][0], at[1] - PLACES[b][1]))[0];
    if (PLACES[nearest] !== place) return this.#wrong('instruments', { endoscope: 'The endoscope goes in at the navel.', hook: 'The hook is for the right hand. It goes to the patient\'s left.', maryland: 'The Maryland is for the left hand. It goes to the patient\'s right.' }[tool]);
    this.inside[tool] = true;
    if (tool !== 'endoscope' && !this.inside.endoscope) return this.#wrong('instruments', 'The instrument went in without a view. The bowel is injured.', { critical: true, at, insert: tool });
    return this.#good({ endoscope: 'The endoscope is in. Now you can watch the instruments come in.', hook: 'The hook is in view.', maryland: 'The Maryland is in view.' }[tool], { insert: tool });
  }
}
