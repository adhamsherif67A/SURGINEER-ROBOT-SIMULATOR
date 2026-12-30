// The result at the end of a surgery case.
import { clock, remember } from './attempts.js';
import { reasons } from './score.js';

const $ = (id) => document.getElementById(id);
const row = (tag, ...cells) => {
  const tr = document.createElement('tr');
  tr.append(...cells.map((text, i) => Object.assign(document.createElement(i ? tag : 'th'), { textContent: text })));
  return tr;
};
const CRITERIA = [
  ['triangle', 'The triangle beside the gallbladder is cleared'],
  ['lowerThird', 'The lower third of the gallbladder is separated from the liver'],
  ['twoStructures', 'Two, and only two, structures are seen entering the gallbladder'],
];

/** result: from score.js. picture: of the critical view, or nothing. */
export function showReport(result, picture) {
  $('verdict').textContent = result.passed ? 'Passed' : 'Not passed';
  $('why').textContent = result.passed ? 'You reached the critical view of safety, without a critical injury and in time.' : reasons(result).join(' ');
  const skipped = result.phases.filter((p) => p.skipped).map((p) => p.name.toLowerCase());
  if (skipped.length) $('why').textContent += ` You skipped ${skipped.join(' and ')}. That counts as not done.`;
  $('criteria').replaceChildren(...CRITERIA.map(([id, text]) => {
    const li = document.createElement('li');
    li.className = result.view[id] ? 'yes' : 'no';
    li.append(Object.assign(document.createElement('b'), { textContent: result.view[id] ? 'Yes' : 'No' }), ` ${text}.`);
    return li;
  }));
  $('phase-rows').replaceChildren(...result.phases.map((p) => row('td', p.name, p.skipped ? 'skipped' : `${p.steps} of ${p.of}`, p.mistakes, p.critical, p.hints)));
  $('took').textContent = clock(result.time);
  $('report-picture').hidden = !picture;
  if (picture) $('report-picture').src = picture;
  $('saved').textContent = remember(result);
  $('report-rules').textContent = result.version;
  $('report').showModal();
}
$('report-close').onclick = () => $('report').close();
$('report-again').onclick = () => location.reload();
$('see-report').onclick = () => $('report').showModal();
