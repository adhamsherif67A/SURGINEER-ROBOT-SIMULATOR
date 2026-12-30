import { TASKS, attempts, describe, forget } from './attempts.js';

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
$('forget').onclick = () => {
  if (!confirm('Delete all results saved in this browser? This cannot be undone.')) return;
  forget();
  show();
};
show();
