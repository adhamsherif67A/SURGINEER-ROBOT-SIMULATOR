// Puts a finished training into the site: three stages of the AI in src/wire-brains.json, and the curve into wire.html.
// node tools/pack-wire.js <last round> <folder of the training that is used> [folders of the other trainings]
import { readFileSync, writeFileSync } from 'node:fs';

const [end, ...folders] = process.argv.slice(2);
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const curves = folders.map((f) => read(`${f}/curve.json`).filter((p) => p.round <= Number(end)));
const TEXTS = {
  1: 'The AI after 17 minutes of practice. It hardly moves, because it does not know yet what brings points.',
  3: 'The AI after 51 minutes of practice. It has found the way, but it is slow and unsure.',
  [end]: 'The AI after 23 hours of practice. The computer played them in about eleven minutes.',
};
const stages = Object.entries(TEXTS).map(([round, text]) => ({ round: Number(round), text, net: read(`${folders[0]}/brain-${round}.json`) }));
writeFileSync('src/wire-brains.json', `${JSON.stringify({ stages })}\n`);

// The curve: how long the AI needs for 30 wires it has never seen, and how far it gets.
const [W, H, L, B] = [560, 210, 44, 30];
const x = (round) => L + (W - L - 12) * Math.sqrt(round / Number(end)); // the start is where most happens
const y = (share) => 12 + (H - B - 12) * (1 - share);
const line = (curve) => curve.map((p) => `${x(p.round).toFixed(1)},${y(Math.max(0, p.along)).toFixed(1)}`).join(' ');
const ticks = [[1, '17 min'], [3, '51 min'], [10, '3 h'], [Number(end), `${Math.round(Number(end) * 1024 / 3600)} h`]];
const svg = `<svg id="curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="How far the AI gets along wires it has never seen: a few percent after 17 minutes of practice, most of the way after 51 minutes, and always to the end after an hour and a half.">
${[0, 0.5, 1].map((v) => `<path d="M${L} ${y(v)}H${W - 12}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${100 * v} %</text>`).join('')}
${ticks.map(([r, t]) => `<text x="${x(r).toFixed(1)}" y="${H - 8}" text-anchor="${r === Number(end) ? 'end' : 'middle'}">${t}</text>`).join('')}
${curves.map((c) => `<polyline points="${line(c)}"/>`).join('')}
${[1, 3, Number(end)].map((r) => `<circle cx="${x(r).toFixed(1)}" cy="${y(curves[0].find((p) => p.round === r).along).toFixed(1)}" r="5"/>`).join('')}
</svg>
    <p class="fine">How far it gets along 30 wires it has never seen, by practice time. Each line is one training from a new start. The dots are the three stages in the task.</p>`;
const page = readFileSync('wire.html', 'utf8');
writeFileSync('wire.html', page.replace(/<!--curve-->[\s\S]*?(?=\n {4}<dl>)/, `<!--curve-->\n    ${svg}`));
