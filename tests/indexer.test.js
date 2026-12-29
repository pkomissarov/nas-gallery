// node --test tests/*.test.js — cache check and date choice of the indexer (indexer/node_modules must be installed).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { isUnchanged } = require('../indexer/indexer.js');

const cached = { mtime: Date.parse('2024-11-17T12:00:05.840Z'), size: 1000, meta: {} };
const at = (iso, size = 1000) => ({ mtime: Date.parse(iso), size });
const TOL = 3000;

test('copy with truncated or FAT-rounded mtime is unchanged', () => {
  assert.ok(isUnchanged(cached, at('2024-11-17T12:00:05.840Z'), TOL));
  assert.ok(isUnchanged(cached, at('2024-11-17T12:00:05.000Z'), TOL));
  assert.ok(isUnchanged(cached, at('2024-11-17T12:00:07.000Z'), TOL));
  assert.ok(isUnchanged(cached, at('2024-11-17T12:00:03.000Z'), TOL));
});

test('real edit or other content is reprocessed', () => {
  assert.ok(!isUnchanged(cached, at('2024-11-17T12:10:05.840Z'), TOL));
  assert.ok(!isUnchanged(cached, at('2024-11-17T12:00:05.840Z', 1001), TOL));
  assert.ok(!isUnchanged(undefined, at('2024-11-17T12:00:05.840Z'), TOL));
});

test('tolerance 0 is the exact comparison', () => {
  assert.ok(isUnchanged(cached, at('2024-11-17T12:00:05.840Z'), 0));
  assert.ok(!isUnchanged(cached, at('2024-11-17T12:00:05.000Z'), 0));
});

const { dateFromExif, dateFromVideo } = require('../indexer/indexer.js');
const MTIME = Date.parse('2008-01-18T07:32:00Z');

test('zero capture date falls back to the next source', () => {
  const zero = new Date(0, -1, 0);   // what exifr returns for "0000:00:00 00:00:00"
  const shot = new Date('2007-12-30T10:00:00Z');
  assert.strictEqual(dateFromExif({ DateTimeOriginal: zero, CreateDate: zero }, MTIME), '2008-01-18T07:32:00.000Z');
  assert.strictEqual(dateFromExif({ DateTimeOriginal: zero, CreateDate: shot }, MTIME), shot.toISOString());
  assert.strictEqual(dateFromExif({ DateTimeOriginal: shot }, MTIME), shot.toISOString());
  assert.strictEqual(dateFromExif({}, MTIME), '2008-01-18T07:32:00.000Z');
});

test('video zero epochs fall back to mtime', () => {
  assert.strictEqual(dateFromVideo({ creationTime: '1904-01-01T00:00:00.000000Z' }, MTIME), '2008-01-18T07:32:00.000Z');
  assert.strictEqual(dateFromVideo({ creationTime: '1970-01-01T00:00:00.000000Z' }, MTIME), '2008-01-18T07:32:00.000Z');
  assert.strictEqual(dateFromVideo({ creationTime: '2019-06-01T12:00:00.000000Z' }, MTIME), '2019-06-01T12:00:00.000Z');
  assert.strictEqual(dateFromVideo({}, MTIME), '2008-01-18T07:32:00.000Z');
});

const { dedupe } = require('../indexer/indexer.js');
const T = (iso, sec = 0) => new Date(Date.parse(iso) + sec * 1000).toISOString();
const shown = (items, depth = 1) => dedupe(items.map(([path, date]) => ({ path, date })), depth).items.map((i) => i.path).sort();

test('dedup: same name at the same moment is one shot, best format shown', () => {
  const t = '2018-05-03T12:00:00.000Z';
  assert.deepStrictEqual(shown([['A/IMG_1.JPG', t], ['A/IMG_1.MOV', T(t, 1)]]), ['A/IMG_1.JPG']);
  assert.deepStrictEqual(shown([['A/x/IMG_2.HEIC', t], ['A/y/IMG_2.JPG', t]]), ['A/y/IMG_2.JPG']);
  assert.deepStrictEqual(shown([['A/x/IMG_3.HEIC', t], ['A/y/IMG_3.MOV', T(t, 2)]]), ['A/x/IMG_3.HEIC']);
  assert.deepStrictEqual(shown([['Trip/IMG_4.JPG', t], ['Trip/dng/Event/IMG_4.DNG', t]]), ['Trip/IMG_4.JPG']);
  // EXIF time without zone vs video time in UTC: 3 h apart is still the same moment
  assert.deepStrictEqual(shown([['A/IMG_5.HEIC', t], ['A/IMG_5.MOV', T(t, 3 * 3600 + 1)]]), ['A/IMG_5.HEIC']);
});

test('dedup: same name at another time is another photo', () => {
  assert.deepStrictEqual(shown([['_iPhone/2017-10/IMG_3857.HEIC', '2017-10-05T10:00:00.000Z'], ['_iPhone/2019-04/IMG_3857.JPG', '2019-04-01T09:13:20.000Z']]),
    ['_iPhone/2017-10/IMG_3857.HEIC', '_iPhone/2019-04/IMG_3857.JPG']);
  assert.deepStrictEqual(shown([['A/IMG_6.JPG', '2018-01-01T10:00:00.000Z'], ['A/IMG_6.MOV', '2018-01-01T10:07:00.000Z']]), ['A/IMG_6.JPG', 'A/IMG_6.MOV']);
  assert.deepStrictEqual(shown([['Trip/dng/IMG_7.DNG', '2014-02-20T10:00:00.000Z']]), ['Trip/dng/IMG_7.DNG']);
  // Lightroom export without capture time: the RAW is still hidden by the JPG of its name
  assert.deepStrictEqual(shown([['Trip/IMG_6329.jpg', '2014-09-30T15:40:20.000Z'], ['Trip/2014-08-21/IMG_6329.DNG', '2014-08-21T16:47:33.000Z']]), ['Trip/IMG_6329.jpg']);
  assert.deepStrictEqual(shown([['A/x/IMG_8.JPG', '2018-01-01T10:00:00.000Z'], ['A/y/IMG_8.JPG', '2018-01-01T10:00:00.000Z']]), ['A/x/IMG_8.JPG', 'A/y/IMG_8.JPG']);
  assert.deepStrictEqual(shown([['A/IMG_9.JPG', '2018-01-01T10:00:00.000Z'], ['B/IMG_9.HEIC', '2018-01-01T10:00:00.000Z']]), ['A/IMG_9.JPG', 'B/IMG_9.HEIC']);
});

const { mergeInFolder, getMediaInfo } = require('../indexer/indexer.js');
test('dedup: one folder keeps the best format before indexing', () => {
  const kept = (rels) => mergeInFolder(rels.map((rel) => ({ rel, info: getMediaInfo(rel) }))).map((f) => f.rel).sort();
  assert.deepStrictEqual(kept(['A/IMG_1.JPG', 'A/IMG_1.MOV', 'A/IMG_1.DNG']), ['A/IMG_1.JPG']);
  assert.deepStrictEqual(kept(['A/IMG_2.HEIC', 'A/IMG_2.MOV']), ['A/IMG_2.HEIC']);
  assert.deepStrictEqual(kept(['A/x/IMG_3.HEIC', 'A/y/IMG_3.JPG', 'A/dng/IMG_3.DNG']), ['A/dng/IMG_3.DNG', 'A/x/IMG_3.HEIC', 'A/y/IMG_3.JPG']);
});
