// Saved results of all fields, in this browser. account.js copies them to the account of a signed-in person.
const GUEST = 'attempts';
const MINE = 'account-attempts'; // apart, so that nobody's results mix on a shared computer. An empty one still means: signed in
export const KEEP = 200; // the newest ones. Ours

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

/** Somebody is signed in in this browser. */
export function signedIn() {
  try { return localStorage.getItem(MINE) !== null; } catch { return false; }
}
const key = () => (signedIn() ? MINE : GUEST);

/** All saved results, oldest first: of the account when somebody is signed in. Those with sent are in the account. */
export function attempts(from = key()) {
  try {
    const list = JSON.parse(localStorage.getItem(from));
    return Array.isArray(list) ? list.filter((r) => r && r.task in TASKS) : [];
  } catch { return []; } // storage is off or holds something else
}

/** The newest one of a task. */
export const last = (task) => attempts().findLast((r) => r.task === task);
/** The same for a briefing, with its date. */
export function lastLine(task) {
  const r = last(task);
  return r ? `${describe(r)}, on ${new Date(r.date).toLocaleDateString('en-GB', { dateStyle: 'long' })}.` : 'None yet.';
}

export const store = (list, to = key()) => localStorage.setItem(to, JSON.stringify(list.slice(-KEEP)));

/** After signing in. bring: the results made without an account go to it. */
export function join(bring) {
  store(bring ? attempts(GUEST) : [], MINE);
  if (bring) localStorage.removeItem(GUEST);
}

/** After signing out: the account's results leave this browser, and what was never sent stays. */
export function leave() {
  const unsent = attempts(MINE).filter((r) => !r.sent);
  localStorage.removeItem(MINE);
  if (unsent.length) store([...attempts(GUEST), ...unsent], GUEST);
}

/** Saves a result and returns a line about it and the one before. Only results under the same rules are compared. */
export function remember(result) {
  const list = attempts();
  const before = list.findLast((r) => r.task === result.task && r.version === result.version);
  try { store([...list, { ...result, date: new Date().toISOString() }]); } catch { return 'This browser does not allow storage, so the result is not saved.'; }
  const mine = signedIn();
  if (mine) import('./account.js').then((account) => account.sync()).catch(() => {}); // it is sent on the next visit instead
  return `Saved in this browser${mine ? ' and, once you are online, in your account' : ''}. ${before ? `The time before: ${describe(before)}.` : 'This is your first one.'}`;
}

/** Only without an account. */
export function forget() { localStorage.removeItem(GUEST); }
