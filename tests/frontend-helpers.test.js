// node --test tests/ — pure helpers from frontend/js/app.js, loaded without a browser.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../frontend/js/app.js'), 'utf8');
function extract(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `no function ${name}`);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unbalanced ${name}`);
}
const consts = src.match(/const RENDERABLE_EXT = .*\n/)[0];
const ctx = vm.createContext({});
vm.runInContext([consts, ...['isBrowserRenderable', 'displayName', 'searchable', 'normalizeManifest'].map(extract)].join('\n')
  + '\nthis.h = {isBrowserRenderable, displayName, searchable, normalizeManifest};', ctx);
const h = ctx.h;

test('displayName', () => {
  assert.strictEqual(h.displayName('2024-11_Отпуск_Сочи'), '2024-11 Отпуск Сочи');
  assert.strictEqual(h.displayName('_iPhone_Anna'), '_iPhone Anna');
  assert.strictEqual(h.displayName('Holidays 2019'), 'Holidays 2019');
  assert.strictEqual(h.displayName('a__b_'), 'a b_');
});

test('search treats _ and space alike', () => {
  assert.ok(h.searchable('2024-11_Отпуск_Сочи/IMG_1.JPG').includes(h.searchable('отпуск сочи')));
});

test('renderable formats', () => {
  for (const f of ['a.JPG', 'b.jpeg', 'c.png', 'd.webp', 'e.gif', 'f.MOV', 'g.mp4']) assert.ok(h.isBrowserRenderable(f), f);
  for (const f of ['a.HEIC', 'b.heif', 'c.DNG', 'd.cr2', 'e.NEF', 'noext']) assert.ok(!h.isBrowserRenderable(f), f);
});

test('v1 passes through, v2 normalises to the same objects', () => {
  const v1 = { photos: [
    { id: 'a', path: 'Al_bum/x.jpg', filename: 'x.jpg', album: 'Al_bum', kind: 'photo', width: 4, height: 3, date: '2024-11-17T11:28:08.000Z', camera: 'X' },
    { id: 'b', path: 'v.mov', filename: 'v.mov', album: '', kind: 'video', width: 2, height: 1, duration: 8.7, date: '2020-01-01T00:00:00.000Z' },
  ] };
  assert.strictEqual(h.normalizeManifest(v1), v1.photos);
  const v2 = { v: 2, albums: ['', 'Al_bum'], items: [['a', 1, 'x.jpg', 1731842888, 4, 3], ['b', 0, 'v.mov', 1577836800, 2, 1, 8.7]] };
  const got = JSON.parse(JSON.stringify(h.normalizeManifest(v2)));
  assert.deepStrictEqual(got, [
    { id: 'a', album: 'Al_bum', filename: 'x.jpg', path: 'Al_bum/x.jpg', date: '2024-11-17T11:28:08.000Z', width: 4, height: 3, kind: 'photo' },
    { id: 'b', album: '', filename: 'v.mov', path: 'v.mov', date: '2020-01-01T00:00:00.000Z', width: 2, height: 1, kind: 'video', duration: 8.7 },
  ]);
});

test('real library: v2 built by the indexer matches v1 on every field the frontend reads', { skip: !process.env.GALLERY_V1 }, () => {
  const v1 = JSON.parse(fs.readFileSync(process.env.GALLERY_V1, 'utf8')).photos;
  const albums = [...new Set(v1.map((p) => p.album || ''))].sort();
  const idx = new Map(albums.map((a, i) => [a, i]));
  const v2 = { v: 2, albums, items: v1.map((p) => {
    const r = [p.id, idx.get(p.album || ''), p.filename, Math.round(Date.parse(p.date) / 1000), p.width || 0, p.height || 0];
    if (p.kind === 'video') r.push(Math.round((p.duration || 0) * 10) / 10);
    return r;
  }) };
  const got = h.normalizeManifest(v2);
  assert.strictEqual(got.length, v1.length);
  for (let i = 0; i < v1.length; i++) {
    const a = v1[i], b = got[i];
    for (const k of ['id', 'album', 'filename', 'path', 'kind', 'width', 'height']) assert.strictEqual(b[k], a[k] || (k === 'album' ? '' : a[k]), `${k} @ ${a.path}`);
    assert.strictEqual(Date.parse(b.date), Math.round(Date.parse(a.date) / 1000) * 1000, `date @ ${a.path}`);
  }
});
