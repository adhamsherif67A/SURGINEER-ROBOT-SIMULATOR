// Saved results of all fields. They stay in this browser.
const KEY = 'attempts';
const KEEP = 200; // the newest ones. Ours

export const TASKS = { surgery: 'Surgery', wire: 'Wire tracing', chips: 'Chip placement', gears: 'Watch gears' };

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const WORDS = {
  surgery: (r) => {
    const skipped = r.phases.filter((p) => p.skipped).length;
    return `${r.passed ? 'Passed' : 'Not passed'}, ${count(r.phases.reduce((sum, p) => sum + p.mistakes, 0), 'mistake')}, ${r.critical} critical${skipped ? `, ${count(skipped, 'phase')} skipped` : ''}`;
  },
  wire: (r) => count(r.touches, 'touch', 'touches'),
  chips: (r) => `${r.good} of ${r.of} chips good, ${count(r.drops, 'drop')}`,
  gears: (r) => `${r.seated} of ${r.of} wheels in place, ${count(r.drops, 'drop')}`,
};
/** One result in a line of text. */
export const describe = (r) => `${WORDS[r.task](r)}, ${clock(r.time)} min`;

/** All saved results, oldest first. */
export function attempts() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.filter((r) => r && r.task in TASKS) : [];
  } catch { return []; } // storage is off or holds something else
}

/** The newest one of a task. */
export const last = (task) => attempts().findLast((r) => r.task === task);

/** Saves a result and returns a line about it and the one before. Only results under the same rules are compared. */
export function remember(result) {
  const list = attempts();
  const before = list.findLast((r) => r.task === result.task && r.version === result.version);
  try { localStorage.setItem(KEY, JSON.stringify([...list, { ...result, date: new Date().toISOString() }].slice(-KEEP))); } catch { return 'This browser does not allow storage, so the result is not saved.'; }
  return `Saved in this browser. ${before ? `The time before: ${describe(before)}.` : 'This is your first one.'}`;
}

export function forget() { localStorage.removeItem(KEY); }
