import assert from 'node:assert/strict';
import test from 'node:test';
import { Access, PLACES, STEPS } from '../src/access.js';

const kinds = (...results) => results.map((r) => r.kind);

/** The steps of STEPS.md in order. Stops before the step called stop. */
function play(stop) {
  const a = new Access();
  const moves = {
    position: () => a.check(),
    opened: () => [a.knife([-0.01, 0], [0.01, 0]), a.spread([0, 0]), a.spread([0, 0]), a.spread([0, 0])],
    cameraPort: () => a.port([0, 0]),
    gas: () => a.setGas(12),
    looked: () => [a.look([0, 0]), a.pause()],
    ports: () => ['hook', 'maryland', 'helper'].map((n) => [a.look(PLACES[n]), a.port(PLACES[n])]),
    tilt: () => [a.setTilt('head', 'up'), a.setTilt('side', 'right')],
    docked: () => a.dock(),
    instruments: () => [a.insert('endoscope', [0, 0]), a.insert('hook', PLACES.hook), a.insert('maryland', PLACES.maryland)],
  };
  for (const { id } of STEPS) {
    if (id === stop) return a;
    assert.equal(a.next.id, id);
    moves[id]();
  }
  return a;
}

test('the listed steps finish the phase without a mistake', () => {
  const a = play();
  assert.equal(a.next, undefined);
  assert.deepEqual(a.mistakes, []);
});

test('a port or instrument that goes in unseen injures the bowel, and the case goes on', () => {
  const a = play('ports');
  a.look(PLACES.maryland);
  assert.deepEqual(kinds(a.port(PLACES.hook), a.port(PLACES.maryland)), ['critical', 'good']);
  assert.ok(a.critical && a.ports.hook);
  const b = play('instruments');
  assert.equal(b.insert('hook', PLACES.hook).kind, 'critical');
  assert.ok(b.inside.hook);
});

test('cutting on with the knife is a mistake first, and an injury at the last layer', () => {
  const a = play('opened');
  const cut = () => a.knife([-0.01, 0], [0.01, 0]).kind;
  assert.equal(cut(), 'good');
  assert.equal(cut(), 'mistake');
  a.spread([0, 0]);
  a.spread([0, 0]);
  assert.equal(cut(), 'critical');
});

test('steps out of order are refused, and counted', () => {
  const a = new Access();
  a.dock(); a.setGas(12); a.look([0, 0]); a.port([0, 0]); a.insert('hook', PLACES.hook);
  assert.equal(a.mistakes.length, 5);
  assert.ok(!a.critical && !a.docked && !a.gas && !a.scope && !a.ports.camera && !a.inside.hook);
  const b = play('tilt');
  assert.equal(b.dock().kind, 'mistake');
  const c = play('instruments');
  assert.equal(c.setTilt('head', 'down').kind, 'mistake');
  assert.equal(c.tilt.head, 'up');
});

test('too little gas leaves the step open, and says so', () => {
  const a = play('gas');
  assert.equal(a.setGas(0).kind, 'note');
  assert.equal(a.next.id, 'gas');
});

test('too much gas is a mistake that can be corrected', () => {
  const a = play('gas');
  assert.equal(a.setGas(20).kind, 'mistake');
  assert.equal(a.next.id, 'gas');
  assert.equal(a.setGas(12).kind, 'good');
  assert.equal(a.next.id, 'looked');
});

test('each instrument only goes into its own port', () => {
  const a = play('instruments');
  a.insert('endoscope', [0, 0]);
  assert.equal(a.insert('hook', PLACES.maryland).kind, 'mistake');
  assert.equal(a.insert('hook', PLACES.helper).kind, 'mistake');
  assert.ok(!a.inside.hook);
});
