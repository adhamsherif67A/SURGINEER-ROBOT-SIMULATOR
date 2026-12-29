import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, PerspectiveCamera, Vector2, Vector3 } from 'three';
import { cutAlongPath } from '../src/cut.js';
import { testShape } from '../src/shape.js';
import { Tissue } from '../src/tissue.js';

const W = 1000, H = 800;
const strandMiddle = (t, i) => new Vector3().fromArray(t.pos, 3 * t.linkVertex[i]).lerp(new Vector3().fromArray(t.linkAnchor, 3 * i), 0.5);

function scene(cameraAt) {
  const geometry = testShape();
  const tissue = new Tissue(geometry.attributes.position.array, Uint32Array.from(geometry.index.array));
  const camera = new PerspectiveCamera(40, W / H, 0.005, 2);
  camera.position.set(...cameraAt);
  camera.lookAt(0, -0.015, 0);
  camera.updateMatrixWorld();
  const onScreen = (i) => { const p = strandMiddle(tissue, i).project(camera); return new Vector2((p.x + 1) * W / 2, (1 - p.y) * H / 2); };
  return { tissue, wall: new Mesh(geometry), camera, onScreen };
}

test('one fast drag cuts the strands in the middle of its path, not only at its ends', () => {
  const { tissue, wall, camera, onScreen } = scene([0, -0.15, 0.001]); // from below, nothing hides the strands
  const points = Array.from(tissue.linkAlive, (_, i) => onScreen(i));
  const y = H / 2;
  const xs = points.map((p) => p.x);
  const from = new Vector2(Math.min(...xs), y), to = new Vector2(Math.max(...xs), y);
  const onPath = points.map((p) => Math.abs(p.y - y) < 5);
  assert.ok(onPath.filter(Boolean).length > 5);
  cutAlongPath(tissue, wall, camera, from, to, W, H);
  onPath.forEach((on, i) => { if (on) assert.equal(tissue.linkAlive[i], 0, `strand ${i} was skipped`); });
  assert.ok(tissue.linksLeft > 0, 'strands far from the path must survive');
});

test('strands hidden behind the tissue cannot be cut', () => {
  const { tissue, wall, camera } = scene([0, 0.15, 0.001]); // from above, the tissue hides the strands
  cutAlongPath(tissue, wall, camera, new Vector2(W * 0.45, H / 2), new Vector2(W * 0.55, H / 2), W, H);
  assert.equal(tissue.cut, 0);
});
