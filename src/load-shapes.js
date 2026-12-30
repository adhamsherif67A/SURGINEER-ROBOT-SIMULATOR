import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Loads a .glb file. The built site packs these with gzip, see vite.config.js. onProgress gets a share from 0 to 1. */
export async function loadShapes(url, onProgress = () => {}) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const total = Number(answer.headers.get('Content-Length'));
  const parts = [];
  let size = 0;
  for (const reader = answer.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    if (total) onProgress(Math.min(1, size / total));
  }
  let file = new Blob(parts);
  const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (a === 0x1f && b === 0x8b) file = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob(); // a server may have unpacked it already
  return new GLTFLoader().parseAsync(await file.arrayBuffer(), url.slice(0, url.lastIndexOf('/') + 1));
}
