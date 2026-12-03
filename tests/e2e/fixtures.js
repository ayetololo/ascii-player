// Generates small WAV files (and junk files) for the browser tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export function wav(seconds = 1.5, freq = 440) {
  const rate = 8000, n = Math.floor(rate * seconds), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / rate * freq * 2 * Math.PI) * 8000), 44 + i * 2);
  return buf;
}
export function makeFixtures(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ascii-player-fx-'));
  const out = {};
  for (const [name, content] of Object.entries(files)) { out[name] = path.join(dir, name); fs.writeFileSync(out[name], content); }
  return out;
}
