import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../../js/queue.js';

test('empty queue has no current', () => {
  const q = createQueue();
  assert.equal(q.current(), null);
  assert.equal(q.next(), null);
});
test('set, next, prev', () => {
  const q = createQueue(); q.set(['a', 'b', 'c'], 1);
  assert.equal(q.current(), 'b');
  assert.equal(q.next(), 'c');
  assert.equal(q.prev(), 'b');
  assert.equal(q.prev(), 'a');
  assert.equal(q.prev(), 'a');
});
test('end of list: repeat off stops, all wraps, one repeats only on auto', () => {
  const q = createQueue(); q.set(['a', 'b'], 1);
  assert.equal(q.next({ auto: true }), null);
  q.set(['a', 'b'], 1); q.setRepeat('all');
  assert.equal(q.next({ auto: true }), 'a');
  q.set(['a', 'b'], 0); q.setRepeat('one');
  assert.equal(q.next({ auto: true }), 'a');
  assert.equal(q.next(), 'b');
});
test('shuffle keeps current first and restores order', () => {
  const q = createQueue(); q.set(['a', 'b', 'c', 'd', 'e'], 2);
  q.setShuffle(true, () => 0.3);
  const s = q.state();
  assert.equal(q.current(), 'c');
  assert.equal(s.ids[0], 'c');
  assert.deepEqual([...s.ids].sort(), ['a', 'b', 'c', 'd', 'e']);
  q.next();
  const cur = q.current();
  q.setShuffle(false);
  assert.deepEqual(q.state().ids, ['a', 'b', 'c', 'd', 'e']);
  assert.equal(q.current(), cur);
});
test('add appends; playNext inserts after current', () => {
  const q = createQueue(); q.set(['a', 'b'], 0);
  q.add('c'); q.playNext('z');
  assert.deepEqual(q.state().ids, ['a', 'z', 'b', 'c']);
});
test('remove current advances to the following song', () => {
  const q = createQueue(); q.set(['a', 'b', 'c'], 1);
  q.remove('b');
  assert.equal(q.current(), 'c');
  q.remove('c');
  assert.equal(q.current(), null);
  assert.deepEqual(q.state().ids, ['a']);
});
test('remove the only song leaves nothing', () => {
  const q = createQueue(); q.set(['a'], 0); q.remove('a');
  assert.equal(q.current(), null);
});
test('remove earlier song keeps current', () => {
  const q = createQueue(); q.set(['a', 'b', 'c'], 2); q.remove('a');
  assert.equal(q.current(), 'c');
});
test('peekNext shows what next would return without moving', () => {
  const q = createQueue(); q.set(['a', 'b'], 0);
  assert.equal(q.peekNext({ auto: true }), 'b');
  assert.equal(q.current(), 'a');
  q.next();
  assert.equal(q.peekNext({ auto: true }), null);
  q.setRepeat('all'); assert.equal(q.peekNext({ auto: true }), 'a');
  q.setRepeat('one'); assert.equal(q.peekNext({ auto: true }), 'b');
  assert.equal(q.current(), 'b');
});
