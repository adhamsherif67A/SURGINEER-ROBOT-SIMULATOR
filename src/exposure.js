// The rules of phase 2, exposure. No 3D here. Steps follow STEPS.md; what is only our choice says so there.

export const FRONT = { right: 0.006, angle: 50 }; // ours: the neck is this far to his right, in metres, and the ducts are this far apart, in degrees
export const BACK = { left: 0.006, head: 0.002 }; // ours: the neck is this far to his left and towards his head
const HOLD = 0.7; // seconds the learner must hold a view. Ours

export const LANDMARKS = {
  sulcus: { name: 'Rouviere\'s sulcus', about: 'a groove in the right liver, beside the neck' },
  segment4: { name: 'the base of segment 4', about: 'the lower edge of the liver just left of the gallbladder bed' },
  fissure: { name: 'the umbilical fissure', about: 'the cleft between segment 4 and the left part of the liver' },
  node: { name: 'the cystic lymph node', about: 'a small bean between the neck and the liver, on the artery' },
  duodenum: { name: 'the duodenum', about: 'the bowel just below the ducts' },
};

export const STEPS = [
  { id: 'lifted', name: 'Gallbladder lifted', hint: 'Ask the assistant to lift the gallbladder.' },
  { id: 'gripped', name: 'Neck gripped', hint: 'Take the Maryland. Open the jaws, bring them to the neck of the gallbladder and close them.' },
  { id: 'front', name: 'Front of the triangle seen', hint: 'Pull the neck down and to the patient\'s right. That is left on your screen. Hold it there.' },
  { id: 'back', name: 'Back of the triangle seen', hint: 'Now pull the neck up and to the patient\'s left. That is right on your screen. Hold it there.' },
  { id: 'landmarks', name: 'Landmarks found', hint: 'Choose "Landmarks" and {click|press Cross on} each one in the picture.' },
  { id: 'paused', name: 'Paused and checked', hint: 'Choose "Pause and check" before any dissection.' },
];

export class Exposure {
  lifted = false;
  gripped = false;
  front = false;
  back = false;
  found = [];
  paused = false;
  holding = null; // 'neck' or 'body'
  mistakes = []; // { step, text, critical }
  hints = []; // { step, text, show }, each one the learner asked for
  #held = 0;
  #tight = false;

  get done() {
    return { lifted: this.lifted, gripped: this.gripped, front: this.front, back: this.back, landmarks: !this.wanted, paused: this.paused };
  }

  /** The first step that is not done, or undefined when the phase is finished. */
  get next() {
    const { done } = this;
    return STEPS.find((s) => !done[s.id]);
  }

  /** The landmark to point at now. */
  get wanted() { return Object.keys(LANDMARKS).find((id) => !this.found.includes(id)); }

  #good(text) { return { kind: 'good', text }; }
  #note(text) { return { kind: 'note', text }; }
  #wrong(step, text, critical = false) {
    this.mistakes.push({ step, text, critical });
    return { kind: critical ? 'critical' : 'mistake', text };
  }

  lift() {
    if (this.lifted) return this.#note('The assistant is holding it.');
    this.lifted = true;
    return this.#good('The assistant grips the top of the gallbladder and pulls it towards the right shoulder.');
  }

  /** part: what the jaws closed on, from Organs.grip. */
  grip(part) {
    if (!part) return null;
    this.holding = part;
    if (part === 'body') return this.#note('You hold the body of the gallbladder. Take the neck, closer to the duct.');
    if (!this.lifted) return this.#wrong('gripped', 'You hold the neck, but the gallbladder still hangs down. Let the assistant lift it first.');
    if (this.gripped) return this.#note('You hold the neck.');
    this.gripped = true;
    return this.#good('You hold the neck. Now open the triangle.');
  }

  release() { this.holding = null; }

  /** Every frame while something is held. pull: metres { x: his right, z: his head }. angle: degrees. strain: 1 is just straight. seen: the neck is in the picture. */
  watch(dt, { pull, angle, tight, torn, seen }) {
    if (torn && !this.torn) {
      this.torn = true;
      return this.#wrong('front', 'You pulled too hard. The cystic duct tore off at the main bile duct, and bile leaks.', true);
    }
    if (tight !== this.#tight) {
      this.#tight = tight;
      if (tight && !this.torn) return this.#note('Careful. The duct is tight. Do not pull harder.');
    }
    if (this.holding !== 'neck' || !this.gripped) return null;
    const front = !this.front && pull.x > FRONT.right && angle > FRONT.angle;
    const back = !this.back && pull.x < -BACK.left && pull.z > BACK.head;
    this.#held = seen && (front || back) ? this.#held + dt : 0;
    if (this.#held < HOLD) return null;
    this.#held = 0;
    if (front) {
      this.front = true;
      return this.#good('The front of the triangle is open.');
    }
    this.back = true;
    return this.#good('The back of the triangle is open.');
  }

  /** id: the landmark the learner points at, or null for anything else. */
  point(id) {
    const { wanted } = this;
    if (!wanted) return this.#note('You found all five.');
    if (!this.lifted) return this.#wrong('landmarks', 'Most of them are still hidden. Let the assistant lift the gallbladder first.');
    const { name, about } = LANDMARKS[wanted];
    if (id !== wanted) return this.#wrong('landmarks', `${id ? `That is ${LANDMARKS[id].name}` : 'That is not it'}. Look for ${name}: ${about}.`);
    this.found.push(id);
    return this.#good(`Yes, ${name}.${this.wanted ? ` Next: ${LANDMARKS[this.wanted].name}.` : ' That was the last one.'}`);
  }

  pause() {
    const { next } = this;
    if (!next) return this.#note('You checked already.');
    if (next.id !== 'paused') return this.#note(`Pausing is always fine. Still to do: ${next.name.toLowerCase()}.`);
    this.paused = true;
    return this.#good('The blue line joins the sulcus, segment 4 and the fissure. Dissect above it, on the liver side, and stay close to the gallbladder.');
  }
}
