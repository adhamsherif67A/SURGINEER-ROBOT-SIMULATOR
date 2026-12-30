import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

/** Halves the 3D files of the built site, without any loss. src/load-shapes.js unpacks them. */
const packShapes = {
  name: 'pack-shapes',
  apply: 'build',
  async writeBundle({ dir }) {
    for (const file of await readdir(dir, { recursive: true })) {
      if (file.endsWith('.glb')) await writeFile(path.join(dir, file), gzipSync(await readFile(path.join(dir, file)), { level: 9 }));
    }
  },
};

export default {
  base: './', // relative paths, so the build also works in a GitHub Pages subfolder
  plugins: [packShapes],
  build: { rolldownOptions: { input: ['index.html', 'tissue.html', 'robot.html', 'theatre.html', 'wire.html', 'chips.html', 'gears.html', 'results.html', 'credits.html'] } },
};
