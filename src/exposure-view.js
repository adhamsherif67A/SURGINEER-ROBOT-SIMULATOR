import { Vector2, Vector3 } from 'three';
import { held } from './arm-panel.js';
import { Exposure, LANDMARKS, STEPS } from './exposure.js';
import { TIGHT } from './organs.js';
import { askHint, markButtons, ring, showAnswer, showFinish, showSteps } from './phase-panel.js';
import { sound } from './sound.js';
import { ORGANS } from './theatre-layout.js';

const $ = (id) => document.getElementById(id);
const [OPEN, SHUT] = [0.3, 0.12]; // jaw angles, radians, at which the Maryland lets go and grips. Ours
// Where the neck shows each side well, from where it hangs. Ours, inside the limits in exposure.js
const HOLD_AT = { front: new Vector3(0.012, -0.003, -0.009), back: new Vector3(-0.018, 0.004, 0.01) };
const POKE = { liver: 0.002, duodenum: 0.002, stomach: 0.004, ligament: 0.006 }; // metres an instrument may press into an organ before it stops. The peritoneum gives way most

/** Phase 2 at the console: draws it, and turns the learner's moves into calls on the rules in exposure.js. */
export class ExposureView {
  exposure = new Exposure();
  aim = new Vector2(); // the crosshair, -1 to 1
  pointing = false;
  #wasOpen = true;
  #block = 0;

  constructor({ field, cart, canvas }) {
    Object.assign(this, { field, cart, canvas, anatomy: field.anatomy });
    $('lift').onclick = () => this.lift();
    $('point').onclick = () => this.setPointing(!this.pointing);
    $('check').onclick = () => {
      this.#tell(this.exposure.pause());
      if (this.exposure.paused && !this.lined) { this.lined = true; this.anatomy.drawLine(); }
    };
    $('hint-2').onclick = () => {
      const { next, wanted } = this.exposure;
      const landmark = next?.id === 'landmarks' ? ` Now: ${LANDMARKS[wanted].name}, ${LANDMARKS[wanted].about}.` : '';
      const { text, show } = askHint(this.exposure, next && next.hint + landmark);
      this.#say('note', text);
      this.#count();
      if (show) this.#showPlace(next.id);
    };
    $('skip-2').onclick = () => this.skip();
    canvas.addEventListener('pointermove', (e) => { if (this.pointing) this.#aimAt(e); });
    canvas.addEventListener('pointerdown', (e) => { if (this.pointing) { this.#aimAt(e); this.press(); } });
    addEventListener('keydown', (e) => { if (this.pointing && e.key === 'Enter' && document.activeElement === canvas && !e.repeat) this.press(); });
    this.#say('note', 'The assistant is ready. What do you do first?');
    this.#count();
  }

  #say(kind, text) { showAnswer($('told'), { kind, text }); }

  #tell(result) {
    if (!result) return;
    this.#say(result.kind, result.text);
    this.#count();
  }

  #count() {
    const { exposure } = this;
    showSteps({ count: $('count-2'), list: $('done-2'), wrong: $('wrong-2') }, STEPS, exposure, this.skipped);
    if (exposure.next || this.finished) return;
    this.finished = true;
    $('hint-2').hidden = $('skip-2').hidden = true;
    $('go-3').hidden = false;
    showFinish($('finish-2'), this.skipped ? 'You skipped this phase. It counts as not done.' : 'Exposure is finished.', exposure.mistakes);
  }

  #showPlace(step) {
    const { organs } = this.anatomy;
    markButtons({ lifted: 'lift', gripped: 'left', front: 'left', back: 'left', landmarks: 'point', paused: 'check' }[step]);
    if (step === 'gripped') ring.show(() => organs.neck.add(ORGANS));
    if (step === 'front' || step === 'back') this.showSide(step);
    if (step === 'landmarks') { const id = this.exposure.wanted; ring.show(() => (this.exposure.wanted === id ? this.anatomy.landmark(id).add(ORGANS) : null)); }
  }

  /** A ring where the neck must be held to see one side. */
  showSide(side) {
    const { organs } = this.anatomy;
    ring.show(() => organs.hung && organs.hung.clone().add(HOLD_AT[side]).add(ORGANS));
  }

  #aimAt(e) {
    const box = this.canvas.getBoundingClientRect();
    this.aim.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
  }

  lift() {
    markButtons();
    this.#tell(this.exposure.lift());
    this.anatomy.grasper.visible = true;
  }

  setPointing(on) {
    this.pointing = on;
    $('point').setAttribute('aria-pressed', on);
    $('cross').hidden = !on;
    this.canvas.style.cursor = on ? 'none' : '';
    if (!on) return;
    markButtons();
    const { wanted } = this.exposure;
    this.#say('note', wanted ? `{Click|Aim and press Cross} on ${LANDMARKS[wanted].name}: ${LANDMARKS[wanted].about}.` : 'You found all five.');
    this.canvas.focus();
  }

  /** Points at what is under the crosshair. */
  press() {
    const hit = this.anatomy.hit(this.field.camera, this.aim);
    const id = this.anatomy.nearest(hit);
    const result = this.exposure.point(id);
    if (result.kind === 'good') this.anatomy.mark(id, hit.point);
    this.#tell(result);
    if (!this.exposure.wanted) { this.setPointing(false); this.#say(result.kind, result.text); }
  }

  /** Finishes the phase without the learner. */
  skip() {
    const { exposure, anatomy } = this;
    this.skipped = true;
    this.setPointing(false);
    Object.assign(exposure, { lifted: true, gripped: true, front: true, back: true, paused: true, found: Object.keys(LANDMARKS) });
    anatomy.grasper.visible = true;
    anatomy.reach = 1;
    if (!anatomy.organs.hung) anatomy.organs.finishLift();
    anatomy.draw();
    if (!this.lined) { this.lined = true; anatomy.drawLine(); }
    this.#say('note', 'The triangle can now be dissected.');
    this.#count();
  }

  /** Runs move(), which moves one arm, and takes it back if an instrument would go into an organ. */
  guard(arm, move) {
    const joints = ['yaw', 'pitch', 'insertion'].filter((j) => arm.has(j));
    const before = joints.map((j) => arm.get(j));
    const deep = this.depth(arm);
    const moved = move();
    if (!moved) return false;
    const now = this.depth(arm);
    if (now.by > POKE[now.in] && now.by > deep.by) {
      joints.forEach((j, i) => arm.set(j, before[i]));
      this.#block += 1;
      if (this.#block === 12) this.#say('note', 'The instrument touches an organ. Go around it.'); // a short brush says nothing
    } else this.#block = 0;
    if (arm === this.cart.arms.ECM) this.field.follow();
    return true;
  }

  /** The organ an instrument is in, and how far: { in, by }. */
  depth(arm) {
    const tip = arm.tipPosition();
    const along = new Vector3().setFromMatrixColumn(arm.links[`${arm.prefix}_adaptor_link`].matrixWorld, 2).normalize();
    this.anatomy.root.updateMatrixWorld(true);
    return this.anatomy.depth(tip, tip.clone().addScaledVector(along, -0.07));
  }

  /** stick: [right, down] of the gamepad, for the crosshair. */
  update(dt, [right, down]) {
    const { exposure, anatomy, field } = this;
    const { organs } = anatomy;
    if (this.pointing) {
      const on = (k) => (held.has(k) ? 1 : 0);
      this.aim.x = Math.max(-1, Math.min(1, this.aim.x + (right + on('arrowright') - on('arrowleft')) * 0.6 * dt));
      this.aim.y = Math.max(-1, Math.min(1, this.aim.y - (down + on('arrowdown') - on('arrowup')) * 0.8 * dt));
      $('cross').style.left = `${330 + ((this.aim.x + 1) / 2) * this.canvas.clientWidth}px`;
      $('cross').style.top = `${((1 - this.aim.y) / 2) * this.canvas.clientHeight}px`;
    }
    if (exposure.lifted && anatomy.reach < 1) {
      anatomy.reach = Math.min(1, anatomy.reach + dt / 1.6);
      if (anatomy.reach === 1) organs.startLift();
    }

    // The Maryland's jaws.
    const arm = this.cart.arms.PSM2;
    const tip = arm.tipPosition();
    const jaw = arm.get('jaw');
    const holds = Boolean(organs.tissue.grabs.learner);
    if (jaw > OPEN) {
      if (holds) { organs.release(); exposure.release(); sound.play('grip'); }
      this.#wasOpen = true;
    } else if (jaw < SHUT && this.#wasOpen) {
      this.#wasOpen = false;
      sound.play('grip');
      this.#tell(exposure.grip(organs.grip(tip.clone().sub(ORGANS))));
    }
    if (organs.tissue.grabs.learner && jaw < SHUT) arm.set('jaw', SHUT - 0.02); // the tissue between the jaws keeps them apart

    anatomy.update(dt, organs.tissue.grabs.learner ? tip : null);
    const seen = organs.neck.add(ORGANS).project(field.camera);
    const strain = organs.strain;
    this.#tell(exposure.watch(dt, { pull: organs.pull, angle: organs.angle, tight: strain > TIGHT, torn: organs.torn, seen: Math.abs(seen.x) < 0.95 && Math.abs(seen.y) < 0.95 && seen.z < 1 }));
    if (organs.torn && !this.leaked) { this.leaked = true; anatomy.leak(); }
    $('angle').textContent = `${organs.angle.toFixed(0)}°`;
    $('strain').textContent = `${Math.round(100 * strain)} %`;
  }
}
