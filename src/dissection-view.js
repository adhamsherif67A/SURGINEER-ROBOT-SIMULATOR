import { Vector3 } from 'three';
import { AnatomyView } from './anatomy-view.js';
import { held } from './arm-panel.js';
import { gamepad } from './device.js';
import { Dissection, LIFTED, STEPS } from './dissection.js';
import { askHint, markButtons, ring, showAnswer, showFinish, showSteps } from './phase-panel.js';
import { sound } from './sound.js';
import { ORGANS } from './theatre-layout.js';

const $ = (id) => document.getElementById(id);
// All ours, in metres.
const TOUCH = 0.002; // the hook catches fat this close
const SLIP = 0.008; // lifted further than this, the fat slips off
const FAT_BITE = 0.0042; // radius of one bite
const BED_BITE = 0.0035; // strands to the liver this close are cut
const WALL = { gallbladder: 0.0015, liver: 0.0006 }; // their surfaces take this much more
const PRESS = 0.006; // an instrument this close presses on a bleeding point
const BLOOD = { hepaticArtery: 0.014, cysticArtery: 0.0085, liver: 0.006 };

/** Phase 3 at the console: draws it, and turns the learner's moves into calls on the rules in dissection.js. Exposure goes on underneath: grip, pull and tear. */
export class DissectionView {
  dissection = new Dissection();
  active = false;
  burning = { current: false, burning: false }; // for the sound: the current is on, and it meets tissue

  /** exposure: the view of phase 2. draw: paints one full picture. */
  constructor({ field, cart, canvas, exposure, draw }) {
    Object.assign(this, { field, cart, canvas, exposure, draw, anatomy: field.anatomy });
    $('go-3').onclick = () => this.start();
    $('burn').onpointerdown = (e) => { this.pushed = true; e.target.setPointerCapture(e.pointerId); };
    $('burn').onpointerup = $('burn').onlostpointercapture = $('burn').onpointercancel = () => { this.pushed = false; };
    $('burn').onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.pushed = true; } };
    $('burn').onkeyup = $('burn').onblur = () => { this.pushed = false; };
    $('confirm').onclick = () => {
      this.#tell(this.dissection.confirm(this.anatomy.organs.torn));
      if (this.dissection.confirmed && !this.saved) { this.#save(); sound.play('picture'); }
    };
    $('help').onclick = () => this.#tell(this.dissection.help());
    $('hint-3').onclick = () => {
      const { next, bleeding } = this.dissection;
      const { text, show } = askHint(this.dissection, bleeding ? 'It bleeds. Put an instrument on the point, without current, and hold it there for 5 seconds.' : next?.hint);
      this.#say('note', text);
      this.#count();
      if (show) this.#showPlace(bleeding ? 'bleeding' : next.id);
    };
  }

  /** Marks what to use, and rings the place where to go on. */
  #showPlace(step) {
    const { organs, sheet } = this.anatomy;
    const { seen, now } = this.dissection;
    const tip = this.cart.arms.PSM1.tipPosition().sub(ORGANS);
    if (step === 'bleeding') { ring.show(() => (this.blood ? this.blood.userData.point.clone().add(ORGANS) : null)); return; }
    if (step === 'confirmed') { markButtons('confirm'); return; }
    if (step === 'checked') { markButtons('left'); this.exposure.showSide(seen.front ? 'back' : 'front'); return; }
    if (step === 'freed') {
      markButtons('right');
      const strand = organs.nextStrand(tip);
      ring.show(() => (organs.tissue.linkAlive[strand] ? organs.strandMiddle(strand).add(ORGANS) : null));
      return;
    }
    const side = step === 'cleared' || step === 'window' ? (now.back < now.front ? 'back' : 'front') : step;
    const pulled = organs.pull.x;
    if (side === 'back' ? pulled > -0.006 : pulled < 0.006) { markButtons('left'); this.exposure.showSide(side); return; } // first turn that side to the camera
    markButtons('right');
    const i = sheet.nextIn(step === 'window' ? 'window' : side, tip);
    ring.show(() => (sheet.left.getX(i) > 0.4 ? new Vector3().fromArray(sheet.base, 3 * i).add(ORGANS) : null));
  }

  #say(kind, text) { showAnswer($('told'), { kind, text }); }

  #tell(result) {
    if (!result?.text) return;
    this.#say(result.kind, result.text);
    this.#count();
  }

  #count() {
    const { dissection } = this;
    showSteps({ count: $('count-3'), list: $('done-3'), wrong: $('wrong-3') }, STEPS, dissection);
    if (!dissection.finished || this.ended) return;
    this.ended = true;
    for (const id of ['hint-3', 'burn', 'confirm', 'help']) $(id).hidden = true;
    showFinish($('finish-3'), dissection.confirmed ? 'You reached the critical view of safety. Version 1 ends here, before anything is clipped or cut.' : 'You asked for help. The case ends safely, without the critical view.', dissection.mistakes);
  }

  start() {
    this.active = true;
    $('robot').dataset.phase = '3';
    this.exposure.setPointing(false);
    this.#say('note', 'Now clear the triangle. What do you open first?');
    this.#count();
  }

  /** Keeps the picture of the critical view in the page. Nothing is sent anywhere. */
  #save() {
    this.draw();
    this.saved = this.canvas.toDataURL('image/jpeg', 0.9);
    $('picture').src = $('keep').href = this.saved;
    $('kept').hidden = false;
  }

  /** hook: the learner drives the hook now, so R2 on the controller is its current. */
  update(dt, hook) {
    this.burning = { current: false, burning: false };
    if (!this.active) return;
    const { dissection, anatomy, field, cart } = this;
    const { organs, sheet } = anatomy;
    const arm = cart.arms.PSM1;
    const tip = arm.tipPosition();
    const at = tip.clone().sub(ORGANS);
    const on = !dissection.finished && (this.pushed || held.has('f') || Boolean(hook && gamepad()?.buttons[7].pressed));

    // The fat on the hook. It is caught by touch, rises with the hook, and slips off when it is pulled too far.
    if (sheet.caught >= 0) {
      sheet.pulled.copy(at).sub(new Vector3().fromArray(sheet.base, 3 * sheet.caught));
      const away = sheet.pulled.dot(this.out);
      if (sheet.pulled.length() > SLIP || (away < LIFTED && !on)) sheet.caught = -1;
    }
    if (sheet.caught < 0) {
      const { distance, i } = sheet.nearest(at);
      if (distance < TOUCH && i >= 0) {
        sheet.caught = i;
        sheet.pulled.set(0, 0, 0);
        const eye = field.camera.position.clone().sub(tip).normalize();
        this.out = new Vector3().fromBufferAttribute(sheet.mesh.geometry.attributes.normal, i).add(eye).normalize(); // away from what lies under it, and towards the viewer
      }
    }
    const lifted = sheet.caught >= 0 && sheet.pulled.dot(this.out) >= LIFTED;
    const strands = on ? organs.strandsAt(at, BED_BITE) : [];

    const seen = tip.clone().project(field.camera);
    const { in: organ, by } = on ? this.exposure.depth(arm) : { by: 0 };
    const result = dissection.burn(dt, {
      on,
      touching: sheet.caught >= 0 || strands.length > 0,
      lifted: sheet.caught < 0 || lifted, // strands to the liver need no lifting: the gallbladder already hangs off it
      visible: Math.abs(seen.x) < 1 && Math.abs(seen.y) < 1 && seen.z < 1,
      gaps: on ? anatomy.gaps(at) : {},
      inside: { bowel: ['duodenum', 'stomach'].includes(organ) ? by + 0.0011 : 0, liver: organ === 'liver' ? by - WALL.liver : 0, gallbladder: on ? organs.depthIn(at) - WALL.gallbladder : 0 }, // any touch of the bowel counts
      blood: this.blood ? at.distanceTo(this.blood.userData.point) : Infinity,
    });
    if (on && (this.puffed = (this.puffed ?? 0) + dt) > 0.09 && (sheet.caught >= 0 || strands.length)) { this.puffed = 0; anatomy.puff(at); }
    this.burning = { current: on, burning: on && (sheet.caught >= 0 || strands.length > 0) };
    if (result?.cut) {
      sound.play('bite');
      if (sheet.caught >= 0) { sheet.cut(sheet.caught, FAT_BITE); sheet.caught = -1; }
      for (const n of strands) organs.tissue.cutLink(n);
      const before = dissection.done;
      this.#tell(dissection.measure({ front: sheet.gone('front'), back: sheet.gone('back'), window: sheet.gone('window'), bed: organs.freed }));
      const { cleared, window } = dissection.done;
      if (cleared && window && !(before.cleared && before.window)) sheet.tidy();
    } else this.#tell(result);
    if (result?.hurt) this.#spill(result.hurt, at);

    const pressing = Boolean(this.blood) && !on && ['PSM1', 'PSM2'].some((name) => cart.arms[name].tipPosition().sub(ORGANS).distanceTo(this.blood.userData.point) < PRESS);
    const neck = organs.neck.add(ORGANS).project(field.camera);
    this.#tell(dissection.watch(dt, { holding: this.exposure.exposure.holding === 'neck', pull: organs.pull, angle: organs.angle, seen: Math.abs(neck.x) < 0.95 && Math.abs(neck.y) < 0.95 && neck.z < 1, pressing }));
    if (this.blood && !dissection.bleeding) { AnatomyView.rinse(this.blood); this.blood = null; }
    if (this.bile) { this.bile.wait -= dt; if (this.bile.wait < 0) { AnatomyView.rinse(this.bile.pool); this.bile = null; } }

    const share = (part) => `${Math.round(100 * Math.min(1, dissection.now[part]))} %`;
    $('gone-front').textContent = share('front');
    $('gone-back').textContent = share('back');
    $('gone-bed').textContent = share('bed');
    $('on-hook').textContent = sheet.caught < 0 ? 'nothing' : lifted ? 'fat, lifted' : 'fat, not lifted';
    $('burn').setAttribute('aria-pressed', on);
  }

  /** Blood or bile where something was injured. */
  #spill(hurt, at) {
    const eye = this.field.camera.position.clone().sub(ORGANS).sub(at).normalize();
    const place = at.clone().addScaledVector(eye, 0.002);
    if (hurt in BLOOD) {
      this.blood = this.anatomy.pool(place, '#5e0404', BLOOD[hurt], 0.7);
      this.blood.userData.point = at.clone();
    } else {
      const pool = this.anatomy.pool(place, '#4d4a06', 0.007);
      if (hurt === 'gallbladder') this.bile = { pool, wait: 4 };
    }
  }
}
