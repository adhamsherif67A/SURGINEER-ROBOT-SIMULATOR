// What the side panels of the phases share: the answer to a move, the steps done and the mistakes.
const NAMES = { critical: 'Critical injury. ', mistake: 'Mistake. ' };

/** result: { kind, text } from the rules. */
export function showAnswer(element, { kind, text }) {
  element.className = `answer ${kind}`;
  element.textContent = `${NAMES[kind] ?? ''}${text}`;
}

/** elements: { count, list, wrong }. rules: a phase with done and mistakes. A skipped phase has no steps done. */
export function showSteps({ count, list, wrong }, steps, { done, mistakes }, skipped) {
  const ready = skipped ? [] : steps.filter((s) => done[s.id]);
  count.textContent = `${ready.length} of ${steps.length} steps done`;
  list.replaceChildren(...ready.map((s) => Object.assign(document.createElement('li'), { textContent: s.name })));
  const critical = mistakes.filter((m) => m.critical).length;
  wrong.textContent = mistakes.length ? `${mistakes.length} ${mistakes.length === 1 ? 'mistake' : 'mistakes'}, ${critical} critical` : 'No mistakes';
}

/** The end of a phase: a line of text and the mistakes made. */
export function showFinish(element, text, mistakes) {
  element.hidden = false;
  element.querySelector('p').textContent = text;
  element.querySelector('ul').replaceChildren(...mistakes.map((m) => Object.assign(document.createElement('li'), { textContent: `${m.critical ? 'Critical: ' : ''}${m.text}` })));
}
