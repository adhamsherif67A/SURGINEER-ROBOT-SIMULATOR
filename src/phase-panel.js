// What the side panels of the phases share: the answer to a move, hints, the steps done and the mistakes.
import { Vector3 } from 'three';
import { write } from './device.js';
import { sound } from './sound.js';
import { voice } from './voice.js';

const NAMES = { critical: 'Critical injury. ', mistake: 'Mistake. ' };

/** result: { kind, text } from the rules. */
export function showAnswer(element, { kind, text }) {
  element.className = `answer ${kind}`;
  write(element, `${NAMES[kind] ?? ''}${text}`);
  sound.answer(kind);
  voice.say(kind, element.textContent);
}

/**
 * A hint, only when the learner asks. The first one for a step is words. Asking again shows the place too.
 * rules: a phase with next and hints, where every hint is written down for the score. Returns { text, show }.
 */
export function askHint(rules, text = rules.next?.hint) {
  const { next, hints } = rules;
  ring.hide(); // the one of an earlier hint
  if (!next) return { text: 'Nothing is left to do here.', show: false };
  const show = hints.at(-1)?.text === text;
  hints.push({ step: next.id, text, show });
  return { text: show ? `${text} Look at the ring or the marked button.` : `${text} Ask again to see where.`, show };
}

/** Marks buttons, by id, and unmarks the others. */
export function markButtons(...ids) {
  for (const b of document.querySelectorAll('.hinted')) b.classList.remove('hinted');
  for (const id of ids) document.getElementById(id)?.classList.add('hinted');
}

const SHOWN = 6; // seconds. Ours
/** A ring on the screen around a place in the scene. */
export const ring = {
  left: 0,
  /** place: returns where it is now, in the room, or null to stop. */
  show(place) { Object.assign(this, { place, left: SHOWN }); },
  hide() { this.left = 0; },
  /** camera, canvas: of the picture that is on the screen, or no camera for none. */
  update(dt, camera, canvas) {
    const element = document.getElementById('ring');
    this.left = Math.max(0, this.left - dt);
    const at = this.left && camera ? this.place() : null;
    element.hidden = !at;
    if (!at) return;
    const box = canvas.getBoundingClientRect();
    const { x, y } = new Vector3().copy(at).project(camera);
    const keep = (v) => Math.max(-0.94, Math.min(0.94, v)); // at the edge when it lies outside the picture
    element.style.left = `${box.left + ((keep(x) + 1) / 2) * box.width}px`;
    element.style.top = `${box.top + ((1 - keep(y)) / 2) * box.height}px`;
  },
};

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** elements: { count, list, wrong }. rules: a phase with done, mistakes and hints. A skipped phase has no steps done. */
export function showSteps({ count: title, list, wrong }, steps, { done, mistakes, hints }, skipped) {
  const ready = skipped ? [] : steps.filter((s) => done[s.id]);
  title.textContent = `${ready.length} of ${steps.length} steps done`;
  list.replaceChildren(...ready.map((s) => Object.assign(document.createElement('li'), { textContent: s.name })));
  const critical = mistakes.filter((m) => m.critical).length;
  wrong.textContent = `${mistakes.length ? `${count(mistakes.length, 'mistake')}, ${critical} critical` : 'No mistakes'}${hints.length ? `. ${count(hints.length, 'hint')} used` : ''}`;
}

/** The end of a phase: a line of text and the mistakes made. */
export function showFinish(element, text, mistakes) {
  element.hidden = false;
  element.querySelector('p').textContent = text;
  element.querySelector('ul').replaceChildren(...mistakes.map((m) => Object.assign(document.createElement('li'), { textContent: `${m.critical ? 'Critical: ' : ''}${m.text}` })));
}
