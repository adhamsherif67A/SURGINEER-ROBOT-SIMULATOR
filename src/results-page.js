import { TASKS, attempts, describe, forget, join, signedIn } from './attempts.js';
import config from './firebase-config.js';

const $ = (id) => document.getElementById(id);
const cell = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' });

function show() {
  const list = attempts().reverse();
  $('none').hidden = list.length > 0;
  $('forget').hidden = list.length === 0;
  $('list').replaceChildren(...Object.entries(TASKS).flatMap(([task, name]) => {
    const own = list.filter((r) => r.task === task);
    if (!own.length) return [];
    const table = document.createElement('table');
    const head = document.createElement('tr');
    head.append(...['Date', 'Result', 'Rules'].map((t) => cell('th', t)));
    table.append(cell('caption', name), head, ...own.map((r) => {
      const tr = document.createElement('tr');
      tr.append(cell('td', day.format(new Date(r.date))), cell('td', describe(r)), cell('td', `version ${r.version}`));
      return tr;
    }));
    return [table];
  }));
}
let account; // account.js, when there are accounts

/** Runs one action at a time, and says so when it fails. */
async function act(doing, action) {
  const buttons = document.querySelectorAll('main button');
  $('account-says').textContent = doing;
  for (const b of buttons) b.disabled = true;
  try {
    await action();
    $('account-says').textContent = '';
  } catch (error) {
    const closed = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(error.code);
    $('account-says').textContent = closed ? 'You closed the Google window. Nothing was changed.'
      : error.code === 'auth/popup-blocked' ? 'Your browser blocked the Google window. Allow pop-ups for this page and try again.'
        : `This did not work${error.code ? ` (${error.code})` : ''}. Check your connection and try again. Your results are still in this browser.`;
  }
  for (const b of buttons) b.disabled = false;
  await showAccount();
}

async function showAccount() {
  const user = await account.person();
  $('signed-out').hidden = Boolean(user);
  $('signed-in').hidden = !user;
  $('who').textContent = user?.email ?? '';
  show();
}

$('forget').onclick = async () => {
  const mine = signedIn();
  if (!confirm(`Delete all results saved in ${mine ? 'your account' : 'this browser'}? This cannot be undone.`)) return;
  if (mine) { await act('Deleting.', account.forgetAll); return; }
  forget();
  show();
};
$('sign-in').onclick = () => act('Waiting for the Google window.', async () => {
  await account.signIn();
  const here = attempts().length;
  join(here > 0 && confirm(`Add the ${here === 1 ? 'result' : `${here} results`} from this browser to your account? Choose Cancel if they belong to somebody else.`));
  await account.sync();
});
$('sign-out').onclick = () => act('Signing out.', account.leaveAccount);
$('delete-account').onclick = () => {
  if (confirm('Delete your account and all results in it? This cannot be undone. Google first asks you to sign in once more.')) act('Deleting your account.', account.deleteAccount);
};

show();
if (config) {
  account = await import('./account.js');
  $('account').hidden = false;
  await showAccount();
  if (signedIn()) await act('Fetching your results.', account.sync);
}
