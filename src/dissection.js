// The rules of phase 3, the critical view of safety. No 3D here. Steps follow STEPS.md; what is only our choice says so there.
import { BACK, FRONT } from './exposure.js';

// All ours. Metres and seconds.
export const BITE = 0.35; // current needed to cut one bite
export const LONG = 1; // a burst longer than this gets a warning
export const LIFTED = 0.002; // the tissue counts as lifted when the hook pulled it this far out
export const CLEARED = 0.85; // share of the fat that must be gone, on each side
const OPENED = 0.08; // share that counts as a first opening
const WINDOW = 0.9;
const FREED = 0.9; // share of the strands under the lower third of the gallbladder
const HOLD = 0.7; // a view must be held this long
const PRESS = 5; // pressing this long stops a bleeding
const NEAR_BLOOD = 0.012; // current this close to a bleeding point is blind
/** How far heat reaches from the hook. Twice as far when the tissue was not lifted off what lies under it. */
export const heat = (seconds, lifted) => (0.0008 + 0.001 * seconds) * (lifted ? 1 : 2);

export const STEPS = [
  { id: 'back', name: 'Back opened', hint: 'Pull the neck to the patient\'s left with the Maryland, so you see the back. Take the hook ({2|D-pad right}). Touch the fat close to the gallbladder, lift it, and give a short burst ({F|R2}).' },
  { id: 'front', name: 'Front opened', hint: 'Pull the neck to the patient\'s right, so you see the front. Open the fat there, close to the gallbladder.' },
  { id: 'cleared', name: 'Triangle cleared', hint: 'Clear the fat from both sides in turn, in small bites. The numbers in the panel show how much is gone. Leave the fat over the main bile duct alone.' },
  { id: 'window', name: 'Window between duct and artery', hint: 'Clear the space between the cystic duct and the cystic artery on both sides, until you can see through it.' },
  { id: 'freed', name: 'Lower third freed from the liver', hint: 'Go to the groove between the neck and the liver. Cut the strands there with short bursts, and work up towards the top.' },
  { id: 'checked', name: 'Seen from the front and the back', hint: 'Hold the neck to the patient\'s right, then to the left. Look each time: two structures, and only two, may enter the gallbladder.' },
  { id: 'confirmed', name: 'Critical view confirmed', hint: 'Choose "Confirm critical view".' },
];

const INJURY = {
  mainDuct: [true, 'The heat reached the main bile duct. Bile leaks. Stay close to the gallbladder.'],
  hepaticArtery: [true, 'The heat opened the right hepatic artery. It bleeds heavily, and part of the liver loses blood.'],
  bowel: [true, 'The current burned a hole in the bowel.'],
  cysticDuct: [false, 'The heat damaged the cystic duct, and bile leaks. Lift the tissue further off the duct and use shorter bursts.'],
  cysticArtery: [false, 'The cystic artery bleeds. Do not burn. Press on the point with an instrument and wait.'],
  liver: [false, 'Too deep. The liver bleeds. Press on the point with an instrument and wait.'],
  gallbladder: [false, 'There is a hole in the gallbladder. Bile spills, and the assistant rinses it away. Stay between the gallbladder and the liver.'],
};
const BLEEDS = ['hepaticArtery', 'cysticArtery', 'liver'];

export class Dissection {
  now = { front: 0, back: 0, window: 0, bed: 0 }; // shares that are cleared
  seen = { front: false, back: false };
  confirmed = false;
  stopped = false; // asked for help
  bleeding = null; // what bleeds now
  mistakes = []; // { step, text, critical }
  hints = []; // { step, text, show }, each one the learner asked for
  #hurt = new Set();
  #burst = 0;
  #held = 0;
  #pressed = 0;
  #blind = 0;
  #inBlood = false; // it bled already when this burst began
  #harmed = false; // this burst injured something

  get done() {
    const { front, back, window, bed } = this.now;
    return {
      back: back >= OPENED, front: front >= OPENED, cleared: Math.min(front, back) >= CLEARED, window: window >= WINDOW, freed: bed >= FREED,
      checked: this.seen.front && this.seen.back, confirmed: this.confirmed,
    };
  }

  /** The first step that is not done, or undefined when all are. */
  get next() {
    const { done } = this;
    return STEPS.find((s) => !done[s.id]);
  }

  get finished() { return this.confirmed || this.stopped; }

  #wrong(text, critical = false) {
    this.mistakes.push({ step: this.next?.id, text, critical });
    return { kind: critical ? 'critical' : 'mistake', text };
  }

  #injure(what) {
    if (this.#hurt.has(what) || (BLEEDS.includes(what) && this.bleeding)) return null;
    if (!['cysticArtery', 'liver'].includes(what)) this.#hurt.add(what); // these can bleed again
    if (BLEEDS.includes(what)) { this.bleeding = what; this.#pressed = 0; }
    const [critical, text] = INJURY[what];
    return { ...this.#wrong(text, critical), hurt: what };
  }

  /**
   * One frame of the hook. on: the current flows. touching: the hook holds fat or strands. lifted: that tissue is lifted. visible: the tip is in the picture.
   * gaps: metres from the tip to the surface of { mainDuct, hepaticArtery, cysticDuct, cysticArtery }. inside: metres the tip is in { bowel, liver, gallbladder }. blood: metres to the bleeding point.
   * Returns null or { kind, text, cut, hurt }: cut when one bite is through, hurt when something was injured.
   */
  burn(dt, { on, touching, lifted, visible, gaps, inside, blood = Infinity }) {
    if (!on || this.finished) { this.#burst = this.#blind = 0; return null; }
    const before = this.#burst;
    if (before === 0) { this.#inBlood = Boolean(this.bleeding); this.#harmed = false; }
    this.#burst += dt;
    if (!visible) {
      this.#blind += dt;
      if (this.#blind > 0.3 && !this.#hurt.has('unseen')) {
        this.#hurt.add('unseen');
        return this.#wrong('You used current while the hook was out of the picture. It burned the bowel.', true);
      }
      return null;
    }
    if (this.#inBlood && this.bleeding && blood < NEAR_BLOOD && this.#burst > 0.2 && !this.#hurt.has('blind')) {
      this.#hurt.add('blind');
      return this.#wrong('You burned blindly in blood. The heat reached the main bile duct as well.', true);
    }
    const reach = heat(this.#burst, lifted || !touching);
    const hit = Object.keys(gaps).find((k) => gaps[k] < reach && !this.#hurt.has(k)) ?? Object.keys(inside).find((k) => inside[k] > 0.001 && !this.#hurt.has(k));
    if (hit) { const result = this.#injure(hit); if (result) { this.#harmed = true; return result; } }
    if (before < BITE && this.#burst >= BITE) return touching ? { cut: true } : { kind: 'note', text: 'The hook touches nothing it can cut.' };
    if (before < LONG && this.#burst >= LONG && !this.#harmed) return { kind: 'note', text: 'Let go. A long burst spreads heat to the ducts.' };
    return null;
  }

  /** How much is cleared now. Tells what a bite has finished. */
  measure(now) {
    const before = this.done;
    this.now = now;
    const { done } = this;
    const fresh = STEPS.find((s) => done[s.id] && !before[s.id]);
    if (!fresh) return null;
    if (fresh.id === 'front' && !done.back) return { kind: 'note', text: 'The front is open. The paper we follow opens the back first.' };
    return { kind: 'good', text: `${fresh.name}.${this.ready ? ' Now look from the front and from the back.' : ''}` };
  }

  /** Everything is cleared, so the view can be checked. */
  get ready() { const { done } = this; return done.cleared && done.window && done.freed; }

  /** pull, angle: as in exposure.js. seen: the neck is in the picture. pressing: an instrument without current is on the bleeding point. */
  watch(dt, { holding, pull, angle, seen, pressing }) {
    if (this.finished) return null;
    if (this.bleeding) {
      this.#pressed = pressing ? this.#pressed + dt : 0;
      if (this.#pressed < PRESS) return null;
      this.bleeding = null;
      return { kind: 'good', text: 'The bleeding has stopped. The assistant rinses the blood away.' };
    }
    if (!this.ready || !holding || !seen) { this.#held = 0; return null; }
    const side = pull.x > FRONT.right && angle > FRONT.angle ? 'front' : pull.x < -BACK.left && pull.z > BACK.head ? 'back' : null;
    this.#held = side && !this.seen[side] ? this.#held + dt : 0;
    if (this.#held < HOLD) return null;
    this.#held = 0;
    this.seen[side] = true;
    const other = side === 'front' ? 'back' : 'front';
    return { kind: 'good', text: `From the ${side}: two structures enter the gallbladder.${this.seen[other] ? ' Now confirm the critical view.' : ` Look from the ${other} too.`}` };
  }

  /** torn: the cystic duct tore off. */
  confirm(torn) {
    if (this.finished) return { kind: 'note', text: 'This phase is finished.' };
    if (torn) return this.#wrong('The cystic duct is torn off, so the critical view cannot be reached. Stop and ask for help.');
    if (this.bleeding) return this.#wrong('You cannot judge the view while it bleeds. Stop the bleeding first.');
    const { next } = this;
    if (next.id !== 'confirmed') return this.#wrong(`This is not the critical view yet. Still to do: ${next.name.toLowerCase()}.`);
    this.confirmed = true;
    return { kind: 'good', text: 'This is the critical view of safety: the triangle is clear, the lower third is free, and two structures enter the gallbladder.' };
  }

  help() {
    if (!this.finished) this.stopped = true;
    return { kind: 'note', text: 'You stopped and asked for help. That is a safe ending. It does not count as reaching the critical view.' };
  }
}
