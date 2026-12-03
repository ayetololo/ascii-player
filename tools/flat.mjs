// Writes a "flat" copy of the app: every file in one folder, no subfolders.
// For uploading by hand from a phone, where folders cannot be uploaded.
// Usage: node tools/flat.mjs <output-folder>
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2];
if (!out) { console.error('usage: node tools/flat.mjs <output-folder>'); process.exit(1); }
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// js/ui/art.js -> ui-art.js, js/db.js -> db.js
const flatName = file => path.relative('js', file).split(path.sep).join('-');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);

const scripts = walk('js');
for (const file of scripts) {
  const src = fs.readFileSync(file, 'utf8').replace(/(from\s+['"])(\.{1,2}\/[^'"]+)(['"])/g, (m, a, spec, c) =>
    a + './' + flatName(path.normalize(path.join(path.dirname(file), spec))) + c);
  fs.writeFileSync(path.join(out, flatName(file)), src);
}

const flatten = s => s.replaceAll('css/app.css', 'app.css').replaceAll('vendor/jsmediatags.min.js', 'jsmediatags.min.js')
  .replaceAll('js/app.js', 'app.js').replaceAll('icons/', '');
fs.writeFileSync(path.join(out, 'index.html'), flatten(fs.readFileSync('index.html', 'utf8')));
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), flatten(fs.readFileSync('manifest.webmanifest', 'utf8')));
fs.copyFileSync('css/app.css', path.join(out, 'app.css'));
fs.copyFileSync('vendor/jsmediatags.min.js', path.join(out, 'jsmediatags.min.js'));
for (const f of fs.readdirSync('icons')) fs.copyFileSync(path.join('icons', f), path.join(out, f));

const files = ['./', ...fs.readdirSync(out).sort()];
const sw = fs.readFileSync('sw.js', 'utf8').replace(/const FILES = \[[\s\S]*?\];/, 'const FILES = ' + JSON.stringify(files) + ';');
fs.writeFileSync(path.join(out, 'sw.js'), sw);

console.log(`${fs.readdirSync(out).length} files in ${out}`);
