import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, activeLine } from '../../js/lrc.js';

test('synced lrc with multiple stamps and metadata', () => {
  const r = parseLrc('[ar: Someone]\n[00:12.50][01:02.00]Line one\n[00:20]Second\n\n[00:30.123] \n');
  assert.equal(r.synced, true);
  assert.deepEqual(r.lines.map(l => [l.t, l.text]), [[12.5, 'Line one'], [20, 'Second'], [30.123, ''], [62, 'Line one']]);
});
test('plain text is unsynced', () => {
  const r = parseLrc('Hello\nWorld\r\n');
  assert.equal(r.synced, false);
  assert.deepEqual(r.lines, [{ t: null, text: 'Hello' }, { t: null, text: 'World' }]);
});
test('empty input', () => {
  assert.deepEqual(parseLrc(''), { synced: false, lines: [] });
  assert.deepEqual(parseLrc(null), { synced: false, lines: [] });
});
test('activeLine', () => {
  const { lines } = parseLrc('[00:10]a\n[00:20]b');
  assert.equal(activeLine(lines, 5), -1);
  assert.equal(activeLine(lines, 10), 0);
  assert.equal(activeLine(lines, 25), 1);
});
