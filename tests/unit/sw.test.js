import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const walk = d => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);

test('service worker precaches every app file', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/'([^']+\.(?:js|css|html|png|webmanifest))'/g)].map(m => m[1]));
  const needed = ['index.html', 'manifest.webmanifest', ...walk('js'), ...walk('css'), ...walk('icons').filter(f => f.endsWith('.png')), ...walk('vendor').filter(f => f.endsWith('.js'))];
  assert.deepEqual(needed.filter(f => !listed.has(f)), [], 'files missing from sw.js FILES');
  assert.deepEqual([...listed].filter(f => !fs.existsSync(path.join(root, f))), [], 'sw.js lists files that do not exist');
});
