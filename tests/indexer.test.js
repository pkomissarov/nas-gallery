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
