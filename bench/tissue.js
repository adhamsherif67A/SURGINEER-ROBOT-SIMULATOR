// Run with: node bench/tissue.js
import { testShape } from '../src/shape.js';
import { Tissue } from '../src/tissue.js';
const g = testShape();
const t = new Tissue(g.attributes.position.array, Uint32Array.from(g.index.array));
for (let i = 0; i < 120; i++) t.step(1 / 60);
const times = [];
for (let i = 0; i < 600; i++) { const s = performance.now(); t.step(1 / 60); times.push(performance.now() - s); }
times.sort((a, b) => a - b);
console.log(`${t.count} vertices, ${t.edgeRest.length} edges, ${t.linkAlive.length} links`);
console.log(`step ms: median ${times[300].toFixed(2)}, 99th percentile ${times[594].toFixed(2)}`);
