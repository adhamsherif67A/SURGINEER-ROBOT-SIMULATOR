import assert from 'node:assert/strict';
import test from 'node:test';
import { Access } from '../src/access.js';
import { attempts, describe, last, remember } from '../src/attempts.js';
import { Dissection } from '../src/dissection.js';
import { Exposure } from '../src/exposure.js';
import { LIMIT, reasons, scoreCase } from '../src/score.js';

const played = () => {
  const dissection = new Dissection();
  Object.assign(dissection, { now: { front: 1, back: 1, window: 1, bed: 1 }, seen: { front: true, back: true } });
  dissection.confirm(false);
  return { access: new Access(), exposure: new Exposure(), dissection };
};

test('a confirmed view without a critical injury, in time, passes', () => {
  const r = scoreCase(played(), ['access'], LIMIT);
  assert.equal(r.passed, true);
  assert.deepEqual(r.view, { triangle: true, lowerThird: true, twoStructures: true });
  assert.deepEqual(reasons(r), []);
  assert.equal(r.phases[0].steps, 0);
  assert.equal(r.phases[2].steps, r.phases[2].of);
});

test('no view, a critical injury in any phase, or too much time fails, and says why', () => {
  const late = scoreCase(played(), [], LIMIT + 1);
  assert.equal(late.passed, false);
  assert.match(reasons(late)[0], /20 minutes/);

  const hurt = played();
  hurt.exposure.watch(0.1, { pull: { x: 0, z: 0 }, angle: 0, torn: true });
  const r = scoreCase(hurt, [], 60);
  assert.equal(r.critical, 1);
  assert.equal(r.passed, false);
  assert.deepEqual(reasons(r), ['There was 1 critical injury.']);

  const stopped = { ...played(), dissection: new Dissection() };
  stopped.dissection.help();
  assert.equal(scoreCase(stopped, [], 60).passed, false);
});

test('small mistakes and hints are counted but do not fail a case', () => {
  const rules = played();
  rules.access.dock(); // too early
  rules.access.hints.push({ step: 'opened' });
  const r = scoreCase(rules, [], 60);
  assert.deepEqual([r.phases[0].mistakes, r.phases[0].hints, r.passed], [1, 1, true]);
});

test('results are saved, compared only under the same rules, and survive a broken store', () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  store.attempts = '{broken';
  assert.deepEqual(attempts(), []);
  const run = (version, touches) => remember({ task: 'wire', version, touches, time: 65.4 });
  assert.match(run(1, 1), /first one/);
  assert.match(run(1, 3), /1 touch, 1:05 min/);
  assert.match(run(2, 0), /first one/);
  assert.equal(last('wire').version, 2);
  assert.equal(last('gears'), undefined);
  assert.match(describe({ ...scoreCase(played(), ['access'], 60) }), /^Passed, 0 mistakes, 0 critical, 1 phase skipped, 1:00/);
  globalThis.localStorage.setItem = () => { throw new Error('off'); };
  assert.match(run(1, 1), /not saved/);
});
