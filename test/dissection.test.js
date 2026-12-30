import assert from 'node:assert/strict';
import test from 'node:test';
import { Dissection, STEPS } from '../src/dissection.js';

const far = { mainDuct: 0.02, hepaticArtery: 0.02, cysticDuct: 0.02, cysticArtery: 0.02 };
const safe = { on: true, touching: true, lifted: true, visible: true, gaps: far, inside: { bowel: 0, liver: 0, gallbladder: 0 } };
const all = { front: 1, back: 1, window: 1, bed: 1 };
const right = { holding: true, seen: true, pull: { x: 0.012, z: -0.006 }, angle: 70 };
const left = { holding: true, seen: true, pull: { x: -0.012, z: 0.006 }, angle: 30 };
const burst = (d, state, seconds) => { const said = []; for (let t = 0; t < seconds - 1e-9; t += 0.05) { const r = d.burn(0.05, state); if (r) said.push(r); } d.burn(0.05, { ...state, on: false }); return said; };
const hold = (d, view, seconds = 1) => { let said; for (let t = 0; t < seconds; t += 0.1) said ??= d.watch(0.1, view); return said; };

test('one short burst cuts one bite, a long one only warns', () => {
  const d = new Dissection();
  assert.deepEqual(burst(d, safe, 0.6), [{ cut: true }]);
  assert.equal(burst(d, safe, 0.2).length, 0);
  assert.equal(burst(d, safe, 2).filter((r) => r.cut).length, 1);
  assert.equal(burst(d, { ...safe, touching: false }, 0.6)[0].kind, 'note');
  assert.equal(d.mistakes.length, 0);
});

test('the steps lead to the critical view', () => {
  const d = new Dissection();
  const order = [
    () => d.measure({ front: 0, back: 0.2, window: 0, bed: 0 }), () => d.measure({ front: 0.2, back: 0.2, window: 0, bed: 0 }),
    () => d.measure({ front: 0.9, back: 0.9, window: 0.5, bed: 0 }), () => d.measure({ ...all, bed: 0.1 }), () => d.measure(all),
    () => { hold(d, right); hold(d, left); }, () => d.confirm(false),
  ];
  STEPS.forEach(({ id }, i) => { assert.equal(d.next.id, id); order[i](); });
  assert.ok(d.confirmed && d.finished && !d.next);
  assert.deepEqual(d.mistakes, []);
});

test('the view does not count before all is cleared, without holding the neck, or while it bleeds', () => {
  const d = new Dissection();
  hold(d, right);
  assert.ok(!d.seen.front);
  assert.equal(d.confirm(false).kind, 'mistake');
  d.measure(all);
  hold(d, { ...right, holding: false });
  assert.ok(!d.seen.front);
  burst(d, { ...safe, gaps: { ...far, cysticArtery: 0.001 } }, 0.5);
  hold(d, right);
  assert.ok(!d.seen.front);
  assert.equal(d.confirm(false).kind, 'mistake');
  assert.equal(d.confirmed, false);
});

test('heat reaches further without lifting and with time', () => {
  const near = { ...safe, gaps: { ...far, mainDuct: 0.0018 } };
  assert.ok(!burst(new Dissection(), near, 0.5).some((r) => r.hurt));
  assert.equal(burst(new Dissection(), { ...near, lifted: false }, 0.5)[0].hurt, 'mainDuct');
  const long = new Dissection();
  assert.ok(burst(long, near, 1.5).some((r) => r.hurt === 'mainDuct' && r.kind === 'critical'));
  assert.equal(burst(long, near, 1.5).filter((r) => r.hurt).length, 0, 'the same injury counts once');
});

test('pressing stops a bleeding, burning in blood is critical', () => {
  const d = new Dissection();
  const bleed = () => burst(d, { ...safe, inside: { ...safe.inside, liver: 0.0015 } }, 0.1);
  assert.equal(bleed()[0].hurt, 'liver');
  hold(d, { ...right, pressing: true }, 3);
  hold(d, { ...right, pressing: false }, 0.2);
  hold(d, { ...right, pressing: true }, 3);
  assert.equal(d.bleeding, 'liver', 'the time starts again after letting go');
  assert.equal(hold(d, { ...right, pressing: true }, 3).kind, 'good');
  assert.equal(d.bleeding, null);
  assert.deepEqual(burst(d, { ...safe, blood: 0, inside: { ...safe.inside, liver: 0.0015 } }, 1.5).map((r) => r.hurt ?? r.cut), ['liver', true], 'the burst that starts a bleeding is one mistake, and its message stays');
  assert.equal(burst(d, { ...safe, blood: 0.004 }, 0.5)[0].kind, 'critical');
});

test('current out of the picture is critical, and asking for help ends safely', () => {
  const d = new Dissection();
  assert.equal(burst(d, { ...safe, visible: false }, 0.5)[0].kind, 'critical');
  d.help();
  assert.ok(d.finished && !d.confirmed);
  assert.equal(burst(d, safe, 1).length, 0);
  const torn = new Dissection();
  torn.measure(all);
  assert.equal(torn.confirm(true).kind, 'mistake');
});

test('bites clear the real shapes: fat on one side only, and the lower third of the bed', async () => {
  const { NodeIO } = await import('@gltf-transform/core');
  const { BufferAttribute, BufferGeometry } = await import('three');
  const { AnatomyView } = await import('../src/anatomy-view.js');
  const doc = await new NodeIO().read('public/anatomy.glb');
  const view = new AnatomyView(Object.fromEntries(doc.getRoot().listNodes().filter((n) => n.getMesh()).map((n) => {
    const [part] = n.getMesh().listPrimitives();
    const g = new BufferGeometry().setIndex([...part.getIndices().getArray()]);
    const add = (name, size) => { const a = part.getAttribute(name); if (a) g.setAttribute(name.toLowerCase(), new BufferAttribute(Float32Array.from(a.getArray()), size)); };
    add('POSITION', 3); add('_OPEN', 1); add('_BED', 1);
    return [n.getName(), g];
  })));
  const { organs, sheet } = view;
  organs.finishLift();
  view.draw();
  sheet.cut(24 * 57 + 8, 0.0042); // on the front
  assert.ok(sheet.gone('front') > 0.03 && sheet.gone('back') === 0);
  let bites = 1;
  for (const [part, side] of [['front', 1], ['back', -1]]) for (let r = 5; r < 42; r++) for (let a = 0; a < 16; a++) { // the learner's bites, one after the other
    const i = r * 57 + (side > 0 ? a : 56 - a);
    if (sheet.gone(part) < 0.85 && sheet.left.getX(i) > 0.4) { sheet.cut(i, 0.0042); bites++; }
  }
  assert.ok(sheet.gone('front') >= 0.85 && sheet.gone('back') >= 0.85 && bites < 60, `${bites} bites`);
  assert.ok(view.gaps(organs.neck).mainDuct > 0.004);
  assert.equal(organs.freed, 0);
  const middle = organs.point(0).set(0, 0, 0);
  for (let i = 0; i < organs.count; i++) middle.add(organs.point(i));
  middle.divideScalar(organs.count);
  assert.ok(organs.depthIn(middle) > 0.004, 'the middle is inside');
  for (let i = 0; i < organs.count; i += 7) assert.equal(organs.depthIn(organs.point(i).sub(middle).multiplyScalar(1.7).add(middle)), 0, 'well outside');
  let bed = 0;
  for (const n of organs.lower) if (organs.tissue.linkAlive[n]) { for (const k of organs.strandsAt(organs.point(organs.tissue.linkVertex[n]), 0.005)) organs.tissue.cutLink(k); bed++; }
  assert.equal(organs.freed, 1);
  for (let i = 0; i < 60; i++) organs.update(1 / 60);
  assert.ok(organs.tissue.pos.every(Number.isFinite) && !organs.torn);
});
