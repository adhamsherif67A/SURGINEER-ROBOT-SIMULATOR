import assert from 'node:assert/strict';
import test from 'node:test';
import { phone } from '../src/phone.js';

test('phones and tablets without a mouse get the page to read, computers get the simulator', () => {
  const device = (fine, width, height) => ({ matchMedia: () => ({ matches: fine }), screen: { width, height } });
  assert.ok(phone(device(false, 390, 844)));
  assert.ok(phone(device(true, 844, 390)), 'a phone with a pen');
  assert.ok(phone(device(false, 820, 1180)), 'a tablet');
  assert.ok(!phone(device(true, 1180, 820)), 'a tablet with a mouse');
  assert.ok(!phone(device(true, 1366, 768)));
});
