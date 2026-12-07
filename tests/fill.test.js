import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fill } from '../public/fill.js';

const cat = (id, order, take, extra = {}) => ({ id, name: id, order, take, deleted: false, ...extra });
let seq = 0;
const task = (categoryId, text, extra = {}) =>
  ({ id: `t${String(++seq).padStart(4, '0')}`, categoryId, text, createdAt: seq, doneAt: null, deleted: false, ...extra });
const texts = list => list.map(t => t.text);
const many = (catId, prefix, n) => Array.from({ length: n }, (_, i) => task(catId, prefix + (i + 1)));

test('empty input gives an empty note', () => {
  assert.deepEqual(fill([], []), []);
  assert.deepEqual(fill([cat('a', 0, 2)], []), []);
});

test('single category returns its tasks oldest first', () => {
  const ts = many('a', 'A', 5);
  assert.deepEqual(texts(fill([cat('a', 0, 2)], [...ts].reverse())), ['A1', 'A2', 'A3', 'A4', 'A5']);
});

test('unequal take counts follow the spec example', () => {
  const cats = [cat('cook', 1, 2), cat('social', 0, 3)];
  const ts = [...many('social', 'S', 6), ...many('cook', 'C', 4)];
  assert.deepEqual(texts(fill(cats, ts)), ['S1', 'S2', 'S3', 'C1', 'C2', 'S4', 'S5', 'S6', 'C3', 'C4']);
});

test('a category running out mid-round is skipped, others keep cycling', () => {
  const cats = [cat('a', 0, 2), cat('b', 1, 1), cat('c', 2, 2)];
  const ts = [...many('a', 'A', 3), ...many('b', 'B', 1), ...many('c', 'C', 6)];
  assert.deepEqual(texts(fill(cats, ts)), ['A1', 'A2', 'B1', 'C1', 'C2', 'A3', 'C3', 'C4', 'C5', 'C6']);
});

test('deleted category and its tasks are left out', () => {
  const cats = [cat('a', 0, 1), cat('b', 1, 1, { deleted: true }), cat('c', 2, 1)];
  const ts = [...many('a', 'A', 2), ...many('b', 'B', 2), ...many('c', 'C', 2)];
  assert.deepEqual(texts(fill(cats, ts)), ['A1', 'C1', 'A2', 'C2']);
});

test('ties on createdAt are broken by id', () => {
  const ts = [
    { id: 'z', categoryId: 'a', text: 'Z', createdAt: 5, doneAt: null, deleted: false },
    { id: 'b', categoryId: 'a', text: 'B', createdAt: 5, doneAt: null, deleted: false },
    { id: 'm', categoryId: 'a', text: 'M', createdAt: 5, doneAt: null, deleted: false },
    { id: 'a', categoryId: 'a', text: 'A', createdAt: 9, doneAt: null, deleted: false },
  ];
  assert.deepEqual(texts(fill([cat('a', 0, 3)], ts)), ['B', 'M', 'Z', 'A']);
});

test('done, deleted and orphan tasks are not shown', () => {
  const ts = [
    task('a', 'open'),
    task('a', 'done', { doneAt: 123 }),
    task('a', 'gone', { deleted: true }),
    task('nope', 'orphan'),
  ];
  assert.deepEqual(texts(fill([cat('a', 0, 2)], ts)), ['open']);
});

test('take below 1 is treated as 1, and the input is not modified', () => {
  const cats = [cat('a', 0, 0), cat('b', 1, 1)];
  const ts = [...many('a', 'A', 2), ...many('b', 'B', 2)];
  const copy = JSON.stringify([cats, ts]);
  assert.deepEqual(texts(fill(cats, ts)), ['A1', 'B1', 'A2', 'B2']);
  assert.equal(JSON.stringify([cats, ts]), copy);
});

test('a dragged task (pos) keeps its place, others stay oldest first', () => {
  const ts = many('a', 'A', 4); // createdAt 1..4 relative order
  ts[3].pos = ts[0].createdAt - 1000; // A4 dragged to the top
  ts[1].pos = (ts[2].createdAt + ts[3].createdAt) / 2; // A2 dragged between A3 and A4's old spot
  assert.deepEqual(texts(fill([cat('a', 0, 4)], ts)), ['A4', 'A1', 'A3', 'A2']);
});
