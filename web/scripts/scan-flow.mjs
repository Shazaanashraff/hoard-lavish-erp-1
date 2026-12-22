// Lists the Google Flow pictures dropped into public/flow (see docs/website/google-flow-prompts.md) into
// lib/flow-manifest.json, so the store can use a picture when it is there and keep its neat placeholder when it is not.
// Runs before every build (npm run build); run it by hand after adding pictures for `next dev`.
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(fileURLToPath(import.meta.url), '..', '..');
const root = join(web, 'public', 'flow');
const files = {};
const walk = dir => {
  let names = [];
  try { names = readdirSync(dir); } catch { return; }
  for (const n of names) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (['.webp', '.jpg', '.jpeg', '.png', '.avif'].includes(extname(n).toLowerCase())) {
      const rel = relative(root, p).split('\\').join('/');
      files[rel.slice(0, -extname(rel).length).toLowerCase()] = `/flow/${rel}`;
    }
  }
};
walk(root);
writeFileSync(join(web, 'lib', 'flow-manifest.json'), JSON.stringify(files, Object.keys(files).sort(), 2) + '\n');
console.log(`flow pictures: ${Object.keys(files).length}`);
