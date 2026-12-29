#!/usr/bin/env node
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const zlib = require('node:zlib');
const sharp = require('sharp');
const exifr = require('exifr');

const MEDIA_EXTS = {
  '.jpg':  { priority: 0, kind: 'photo' },
  '.jpeg': { priority: 0, kind: 'photo' },
  '.png':  { priority: 1, kind: 'photo' },
  '.webp': { priority: 2, kind: 'photo' },
  '.heic': { priority: 3, kind: 'photo' },
  '.heif': { priority: 3, kind: 'photo' },
  '.gif':  { priority: 4, kind: 'photo' },
  '.mov':  { priority: 5, kind: 'video' },
  '.mp4':  { priority: 5, kind: 'video' },
  '.m4v':  { priority: 5, kind: 'video' },
  '.3gp':  { priority: 5, kind: 'video' },
  '.dng':  { priority: 6, kind: 'raw' },
  '.cr2':  { priority: 6, kind: 'raw' },
  '.cr3':  { priority: 6, kind: 'raw' },
  '.crw':  { priority: 6, kind: 'raw' },
  '.nef':  { priority: 6, kind: 'raw' },
  '.arw':  { priority: 6, kind: 'raw' },
  '.raf':  { priority: 6, kind: 'raw' },
  '.orf':  { priority: 6, kind: 'raw' },
  '.rw2':  { priority: 6, kind: 'raw' },
};

const STATE_VERSION = 6;
const CONCURRENCY = 8;

const DEFAULTS = {
  thumbSizes: [256, 512, 1024, 2048],
  quality: 82,
  albumDepth: 1,
  // Copies of one library differ in mtime: tools truncate to whole seconds, FAT rounds to 2 s.
  // Not unlimited: a lossless rotation only flips the EXIF orientation and keeps the size.
  mtimeTolerance: 3,
};

function parseArgs(argv) {
  const opts = { ...DEFAULTS, input: null, output: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    switch (a) {
      case '--input': opts.input = path.resolve(v); i++; break;
      case '--output': opts.output = path.resolve(v); i++; break;
      case '--thumb-sizes':
        opts.thumbSizes = v.split(',').map((s) => parseInt(s.trim(), 10)).filter(Boolean);
        i++; break;
      case '--quality': opts.quality = parseInt(v, 10); i++; break;
      case '--album-depth': opts.albumDepth = parseInt(v, 10); i++; break;
      case '--mtime-tolerance': opts.mtimeTolerance = parseFloat(v); i++; break;
      case '--help':
      case '-h':
        printUsage(); process.exit(0);
      default:
        if (a.startsWith('--')) {
          console.error(`Unknown flag: ${a}`);
          printUsage();
          process.exit(2);
        }
    }
  }
  if (!opts.input || !opts.output) { printUsage(); process.exit(2); }
  if (!(opts.mtimeTolerance >= 0)) { console.error('--mtime-tolerance must be a number >= 0'); process.exit(2); }
  opts.thumbSizes = [...new Set(opts.thumbSizes)].sort((a, b) => a - b);
  return opts;
}

function printUsage() {
  console.error([
    'Usage: indexer.js --input <dir> --output <dir> [options]',
    '',
    'Options:',
    '  --thumb-sizes A,B,C  Comma-separated long-edge sizes (default 256,512,1024,2048)',
    '  --quality N          WebP quality 1-100 (default 82)',
    '  --album-depth N      Group scope for cross-format dedup. 1 = first path',
    '                       segment under input is an album (default, for runs',
    '                       on the full library). 0 = entire input is one album',
    '                       (use when indexing a single album).',
    '  --mtime-tolerance S  A file with the same size and mtime within S seconds',
    '                       of the cached one is unchanged (default 3, 0 = exact).',
  ].join('\n'));
}

function getMediaInfo(filename) {
  return MEDIA_EXTS[path.extname(filename).toLowerCase()] || null;
}

function albumKey(rel, depth) {
  if (depth <= 0) return '';
  const parts = rel.split('/');
  // parts.length includes the filename; need at least depth+1 segments for an album
  if (parts.length <= depth) return '';
  return parts.slice(0, depth).join('/');
}

async function walk(root, albumDepth) {
  const all = [];
  async function visit(dir) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      console.error(`! cannot read ${dir}: ${err.message}`);
      return;
    }
    for (const ent of entries) {
      if (ent.name.startsWith('.')) continue;
      let abs = path.join(dir, ent.name);
      // macOS can list a name in NFD (exFAT via fskit) yet only open it in NFC.
      const nfcName = ent.name.normalize('NFC');
      if (nfcName !== ent.name) {
        try { await fs.lstat(abs); } catch { abs = path.join(dir, nfcName); }
      }
      if (ent.isDirectory()) {
        await visit(abs);
        continue;
      }
      if (!ent.isFile()) continue;
      const info = getMediaInfo(ent.name);
      if (!info) continue;
      // IDs and manifest paths use NFC so they match the web server's file names
      // whichever copy of the library (local disk, NFS, SMB) the indexer read.
      all.push({ abs, rel: path.relative(root, abs).normalize('NFC'), info });
    }
  }
  await visit(root);
  return mergeInFolder(all);
}

// In one folder a shared basename is always one shot (Live Photo JPG+MOV, JPG next to its RAW):
// keep the best format before any work is done. Across folders the capture time decides (dedupe).
function mergeInFolder(all) {
  const key = (f) => `${path.dirname(f.rel)}\0${path.parse(f.rel).name.toLowerCase()}`;
  const best = new Map();
  for (const f of all) if (!best.has(key(f)) || best.get(key(f)) > f.info.priority) best.set(key(f), f.info.priority);
  return all.filter((f) => f.info.priority === best.get(key(f)));
}

// Across folders of an album, photos and videos sharing a basename are one shot only when taken at
// the same moment (one photo filed in two folders, a Live Photo whose still sits elsewhere): phones
// number files in a loop, so the same name at another time is another photo. A whole quarter-hour
// difference also counts — EXIF photo times carry no zone while video times are UTC. A RAW is hidden
// by any developed file of its name in the album, whatever the time: Lightroom keeps IMG_1.JPG in the
// album root and dng/<event>/IMG_1.DNG below it, and exports often drop the capture time.
// Equal-priority files are all kept.
const SAME_SHOT_SEC = 3;

function sameMoment(a, b) {
  const d = Math.abs(Date.parse(a) - Date.parse(b)) / 1000;
  if (!(d <= 14 * 3600 + SAME_SHOT_SEC)) return false;
  const r = d % 900;
  return r <= SAME_SHOT_SEC || 900 - r <= SAME_SHOT_SEC;
}

function dedupe(items, albumDepth) {
  const nameKey = (it) => `${albumKey(it.path, albumDepth)}\0${path.parse(it.path).name.toLowerCase()}`;
  const isRaw = (it) => getMediaInfo(it.path).kind === 'raw';
  const developed = new Set(items.filter((it) => !isRaw(it)).map(nameKey));
  const groups = new Map();
  for (const it of items) {
    if (isRaw(it) && developed.has(nameKey(it))) continue;
    const k = nameKey(it);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const priority = (it) => getMediaInfo(it.path).priority;
  const shown = [];
  for (const g of groups.values()) {
    if (g.length === 1) { shown.push(g[0]); continue; }
    const parent = g.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) if (sameMoment(g[i].date, g[j].date)) parent[find(i)] = find(j);
    }
    const shots = new Map();
    g.forEach((it, i) => { const r = find(i); if (!shots.has(r)) shots.set(r, []); shots.get(r).push(it); });
    for (const shot of shots.values()) {
      const best = Math.min(...shot.map(priority));
      shown.push(...shot.filter((it) => priority(it) === best));
    }
  }
  return { items: shown, dropped: items.length - shown.length };
}

// Actual format from the leading bytes: extensions lie in real libraries (HEIC or video saved
// as .JPG, Live Photo motion saved as .HEIC). null = not recognised, the extension decides.
const HEIF_IMAGE_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'avif', 'avis']);
const VIDEO_BRAND_RE = /^(qt {2}|isom|iso[2-9]|mp4[12]|M4V |M4VP|3gp|3g2|MSNV|avc1|dash|f4v )/;
const QT_ATOMS = new Set(['moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);

async function sniffFormat(absPath) {
  let fh;
  try {
    fh = await fs.open(absPath, 'r');
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(32), 0, 32, 0);
    const b = buffer.subarray(0, bytesRead);
    const at = (from, to) => b.subarray(from, to).toString('latin1');
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
    if (at(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
    if (at(0, 4) === 'GIF8') return 'gif';
    if (at(0, 4) === 'RIFF' && at(8, 12) === 'WEBP') return 'webp';
    if (at(4, 8) === 'ftyp') {
      const brand = at(8, 12);
      if (HEIF_IMAGE_BRANDS.has(brand)) return 'heic';
      if (VIDEO_BRAND_RE.test(brand)) return 'video';
      return null;
    }
    if (QT_ATOMS.has(at(4, 8))) return 'video';
    if (at(0, 5) === '<?xml' || at(0, 10) === '<x:xmpmeta') return 'xml';
    return null;
  } catch {
    return null;
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

function stableId(relPath) {
  return crypto.createHash('sha256').update(relPath).digest('hex').slice(0, 16);
}

function isUnchanged(cached, stat, toleranceMs) {
  return !!cached && cached.size === stat.size && Math.abs(cached.mtime - stat.mtime) <= toleranceMs;
}

async function readStat(absPath) {
  const s = await fs.stat(absPath);
  return { mtime: Math.floor(s.mtimeMs), size: s.size };
}

async function readExif(buf) {
  try {
    return await exifr.parse(buf, {
      pick: ['DateTimeOriginal', 'CreateDate', 'GPSLatitude', 'GPSLongitude',
        'Make', 'Model', 'ISO', 'FNumber', 'ExposureTime',
        'FocalLength', 'Orientation'],
    }) || {};
  } catch (_) {
    return {};
  }
}

async function makeDerivativesFromBuffer(buf, id, opts) {
  const baseMeta = await sharp(buf, { failOn: 'none' }).metadata();
  const natural = (baseMeta.orientation && baseMeta.orientation >= 5)
    ? { width: baseMeta.height, height: baseMeta.width }
    : { width: baseMeta.width, height: baseMeta.height };

  await Promise.all(opts.thumbSizes.map((size) =>
    sharp(buf, { failOn: 'none' }).rotate()
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: opts.quality })
      .toFile(path.join(opts.output, 'thumbs', String(size), `${id}.webp`))
  ));

  return { natural };
}

function ffmpegFrame(absPath, seekArgs) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let stderr = '';
    const proc = spawn('ffmpeg', [
      ...seekArgs,
      '-i', absPath,
      '-vframes', '1', '-an',
      '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '2',
      '-',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stdout.on('data', (c) => chunks.push(c));
    proc.stderr.on('data', (c) => stderr += c);
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0 && chunks.length) resolve(Buffer.concat(chunks));
      else reject(new Error(`ffmpeg exit ${code}: ${stderr.slice(-400)}`));
    });
  });
}

// Poster at 0.5 s; clips shorter than that have no frame there, so fall back to the first frame.
async function ffmpegPoster(absPath) {
  try {
    return await ffmpegFrame(absPath, ['-ss', '0.5']);
  } catch {
    return await ffmpegFrame(absPath, []);
  }
}

function runExiftool(args) {
  return new Promise((resolve) => {
    const proc = spawn('exiftool', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    proc.stdout.on('data', (c) => chunks.push(c));
    proc.on('error', () => resolve(null));
    proc.on('close', (code) => {
      resolve(code === 0 ? Buffer.concat(chunks) : null);
    });
  });
}

async function extractRawPreview(absPath) {
  for (const tag of ['JpgFromRaw', 'PreviewImage', 'OtherImage']) {
    const buf = await runExiftool(['-b', `-${tag}`, absPath]);
    if (buf && buf.length > 1024) return buf;
  }
  return null;
}

// Run an external converter that writes a JPEG to a tmp file, return the bytes.
function convertViaTmp(cmd, argsFor, label) {
  return async (absPath) => {
    const tmpPath = path.join(os.tmpdir(),
      `pg-heic-${process.pid}-${crypto.randomBytes(6).toString('hex')}.jpg`);
    try {
      await new Promise((resolve, reject) => {
        const proc = spawn(cmd, argsFor(absPath, tmpPath), { stdio: ['ignore', 'ignore', 'pipe'] });
        let stderr = '';
        proc.stderr.on('data', (c) => stderr += c);
        proc.on('error', reject);
        proc.on('close', (code) => code === 0 ? resolve()
          : reject(new Error(`${label} exit ${code}: ${stderr.slice(-200).trim()}`)));
      });
      const buf = await fs.readFile(tmpPath);
      if (buf.length === 0) throw new Error(`${label}: empty output`);
      return buf;
    } finally {
      await fs.rm(tmpPath, { force: true }).catch(() => {});
    }
  };
}

// HEIC decoders, tried in order. ImageMagick handles HEIC variants (HEVC Main Still Picture
// Profile, newer iPhone encodings) that sharp's bundled libheif refuses; macOS sips (ImageIO)
// is the fallback when ImageMagick's HEIC module is unavailable or broken (e.g. a Homebrew
// libheif/x265 mismatch). Both keep EXIF (date, orientation), which the indexer relies on.
const HEIC_DECODERS = [
  convertViaTmp('magick', (src, dst) => [src, '-quality', '95', dst], 'magick'),
  ...(process.platform === 'darwin'
    ? [convertViaTmp('sips', (src, dst) => ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', src, '--out', dst], 'sips')]
    : []),
];

async function heicToJpeg(absPath) {
  const errors = [];
  for (const decode of HEIC_DECODERS) {
    try {
      return await decode(absPath);
    } catch (err) {
      errors.push(err.message);
    }
  }
  throw new Error(errors.join(' | '));
}

async function loadPhotoBuffer(absPath, sniffed) {
  const ext = path.extname(absPath).toLowerCase();
  const isHeif = sniffed ? sniffed === 'heic' : (ext === '.heic' || ext === '.heif');
  if (isHeif) {
    return await heicToJpeg(absPath);
  }
  return await fs.readFile(absPath);
}

function ffprobeMeta(absPath) {
  return new Promise((resolve) => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=width,height:format=duration:format_tags=creation_time',
      '-of', 'json',
      absPath,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    proc.stdout.on('data', (c) => out += c);
    proc.on('error', () => resolve({}));
    proc.on('close', (code) => {
      if (code !== 0) return resolve({});
      try {
        const data = JSON.parse(out);
        const stream = (data.streams || []).find((s) => s.width && s.height) || {};
        const tags = (data.format && data.format.tags) || {};
        resolve({
          width: stream.width || null,
          height: stream.height || null,
          duration: data.format && parseFloat(data.format.duration) || null,
          creationTime: tags.creation_time || null,
        });
      } catch (_) { resolve({}); }
    });
  });
}

function formatShutter(sec) {
  if (sec >= 1) return `${sec}s`;
  return `1/${Math.round(1 / sec)}`;
}

// A camera with an unset clock writes "0000:00:00 00:00:00", which exifr turns into 1899-11-30;
// videos without a date carry the QuickTime (1904) or Unix zero epoch.
const MIN_VALID_DATE = Date.UTC(1900, 0, 1);
const ZERO_EPOCHS = new Set([Date.UTC(1904, 0, 1), 0]);

function validDate(d) {
  const t = d instanceof Date ? d.getTime() : NaN;
  return Number.isFinite(t) && t >= MIN_VALID_DATE && !ZERO_EPOCHS.has(t);
}

function dateFromExif(exif, fallbackMtime) {
  const d = [exif.DateTimeOriginal, exif.CreateDate].find(validDate);
  return (d || new Date(fallbackMtime)).toISOString();
}

function dateFromVideo(probe, fallbackMtime) {
  const d = probe.creationTime ? new Date(probe.creationTime) : null;
  return (validDate(d) ? d : new Date(fallbackMtime)).toISOString();
}

const magickReencode = convertViaTmp('magick', (src, dst) => [src, '-quality', '95', dst], 'magick');

async function processPhoto(file, stat, opts) {
  const id = stableId(file.rel);
  let buf = await loadPhotoBuffer(file.abs, file.sniffed);
  let dims;
  try {
    dims = await makeDerivativesFromBuffer(buf, id, opts);
  } catch (err) {
    // sharp gives up on some damaged files (e.g. truncated JPEGs) that ImageMagick still
    // decodes, filling the missing part — a partial picture beats a missing one.
    try {
      buf = await magickReencode(file.abs);
      dims = await makeDerivativesFromBuffer(buf, id, opts);
    } catch (err2) {
      throw new Error(`${err.message} | magick fallback: ${err2.message}`);
    }
  }
  const exif = await readExif(buf);
  return {
    id,
    path: file.rel,
    filename: path.basename(file.rel),
    album: path.dirname(file.rel) === '.' ? '' : path.dirname(file.rel),
    kind: 'photo',
    width: dims.natural.width,
    height: dims.natural.height,
    size: stat.size,
    date: dateFromExif(exif, stat.mtime),
    camera: [exif.Make, exif.Model].filter(Boolean).join(' ').trim() || null,
    iso: exif.ISO || null,
    aperture: exif.FNumber || null,
    shutter: exif.ExposureTime ? formatShutter(exif.ExposureTime) : null,
    focalLength: exif.FocalLength || null,
    gps: (exif.GPSLatitude != null && exif.GPSLongitude != null)
      ? [exif.GPSLatitude, exif.GPSLongitude] : null,
  };
}

async function processRaw(file, stat, opts) {
  const id = stableId(file.rel);
  const previewBuf = await extractRawPreview(file.abs);
  if (!previewBuf) throw new Error('no embedded preview in RAW');
  // The embedded preview often carries no EXIF; the RAW itself has the capture time and camera.
  const [rawExif, previewExif, dims] = await Promise.all([
    readExif(file.abs),
    readExif(previewBuf),
    makeDerivativesFromBuffer(previewBuf, id, opts),
  ]);
  const exif = Object.keys(rawExif).length ? rawExif : previewExif;
  return {
    id,
    rawExif: true,
    path: file.rel,
    filename: path.basename(file.rel),
    album: path.dirname(file.rel) === '.' ? '' : path.dirname(file.rel),
    kind: 'photo',
    width: dims.natural.width,
    height: dims.natural.height,
    size: stat.size,
    date: dateFromExif(exif, stat.mtime),
    camera: [exif.Make, exif.Model].filter(Boolean).join(' ').trim() || null,
    iso: exif.ISO || null,
    aperture: exif.FNumber || null,
    shutter: exif.ExposureTime ? formatShutter(exif.ExposureTime) : null,
    focalLength: exif.FocalLength || null,
    gps: (exif.GPSLatitude != null && exif.GPSLongitude != null)
      ? [exif.GPSLatitude, exif.GPSLongitude] : null,
  };
}

async function processVideo(file, stat, opts) {
  const id = stableId(file.rel);
  const [posterBuf, probe] = await Promise.all([
    ffmpegPoster(file.abs),
    ffprobeMeta(file.abs),
  ]);
  const dims = await makeDerivativesFromBuffer(posterBuf, id, opts);
  return {
    id,
    path: file.rel,
    filename: path.basename(file.rel),
    album: path.dirname(file.rel) === '.' ? '' : path.dirname(file.rel),
    kind: 'video',
    width: dims.natural.width,
    height: dims.natural.height,
    size: stat.size,
    duration: probe.duration || null,
    date: dateFromVideo(probe, stat.mtime),
    camera: null, iso: null, aperture: null, shutter: null, focalLength: null, gps: null,
  };
}

async function processOne(file, state, opts) {
  const stat = await readStat(file.abs);
  const cached = state.entries[file.rel];
  if (isUnchanged(cached, stat, opts.mtimeTolerance * 1000)) {
    return { ...cached.meta, _cached: true };
  }
  if (stat.size === 0) {
    const err = new Error('empty file (0 bytes)');
    err.skip = true;
    throw err;
  }
  let kind = file.info.kind;
  let sniffed = null;
  if (kind !== 'raw') {
    sniffed = await sniffFormat(file.abs);
    if (sniffed === 'xml') {
      const err = new Error('not media: XML/XMP sidecar with a media extension');
      err.skip = true;
      throw err;
    }
    if (sniffed === 'video') kind = 'video';
    else if (sniffed && kind === 'video') kind = 'photo';
  }
  const f = { ...file, sniffed };
  let meta;
  if (kind === 'video') meta = await processVideo(f, stat, opts);
  else if (kind === 'raw') meta = await processRaw(f, stat, opts);
  else meta = await processPhoto(f, stat, opts);
  state.entries[file.rel] = { mtime: stat.mtime, size: stat.size, meta };
  return meta;
}

async function pmap(arr, fn, concurrency, onProgress) {
  const result = new Array(arr.length);
  let idx = 0, done = 0;
  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= arr.length) return;
      result[i] = await fn(arr[i], i);
      done++;
      if (onProgress) onProgress(done, arr.length);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return result;
}

function configFingerprint(opts) {
  return `${opts.thumbSizes.join(',')}@q${opts.quality}`;
}

async function loadState(opts) {
  const statePath = path.join(opts.output, '.cache', 'state.json');
  const fp = configFingerprint(opts);
  try {
    const raw = await fs.readFile(statePath, 'utf8');
    const data = JSON.parse(raw);
    if (data.version === STATE_VERSION && data.config === fp) {
      // Reprocessed once: entries dated before zero dates were rejected, RAWs dated from the preview.
      for (const [rel, e] of Object.entries(data.entries)) {
        const raw = getMediaInfo(rel)?.kind === 'raw' && !e.meta.rawExif;
        if (raw || Date.parse(e.meta.date) < MIN_VALID_DATE) delete data.entries[rel];
      }
      return data;
    }
    console.log(`Config changed (${data.config || 'v' + data.version} → ${fp}); wiping derivatives`);
    await fs.rm(path.join(opts.output, 'thumbs'), { recursive: true, force: true });
    await fs.rm(path.join(opts.output, 'previews'), { recursive: true, force: true });
  } catch (_) { /* fall through */ }
  return { version: STATE_VERSION, config: fp, entries: {} };
}

async function saveState(state, opts) {
  const statePath = path.join(opts.output, '.cache', 'state.json');
  state.config = configFingerprint(opts);
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  await fs.writeFile(statePath, JSON.stringify(state));
}

async function cleanupOrphans(seenPaths, state, opts) {
  let removed = 0;
  for (const rel of Object.keys(state.entries)) {
    if (seenPaths.has(rel)) continue;
    const id = state.entries[rel].meta.id;
    await Promise.all(opts.thumbSizes.map((size) =>
      fs.rm(path.join(opts.output, 'thumbs', String(size), `${id}.webp`), { force: true })
    ));
    delete state.entries[rel];
    removed++;
  }
  return removed;
}

// Manifest v2: an album table plus compact positional rows — only what the frontend reads.
//   photo: [id, albumIndex, filename, epochSeconds, width, height]
//   video: [id, albumIndex, filename, epochSeconds, width, height, durationSeconds]
// EXIF stays in the state cache (dist/.cache/state.json) for future use.
function buildManifest(items) {
  const albums = [...new Set(items.map((p) => p.album || ''))].sort();
  const index = new Map(albums.map((a, i) => [a, i]));
  const rows = items.map((p) => {
    const row = [p.id, index.get(p.album || ''), p.filename, Math.round(Date.parse(p.date) / 1000),
      p.width || 0, p.height || 0];
    if (p.kind === 'video') row.push(Math.round((p.duration || 0) * 10) / 10);
    return row;
  });
  return { v: 2, generated: new Date().toISOString(), count: rows.length, albums, items: rows };
}

async function writeAtomic(file, data) {
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
}

async function writeManifest(items, outDir) {
  const json = Buffer.from(JSON.stringify(buildManifest(items)));
  const gz = zlib.gzipSync(json, { level: 9 });
  await writeAtomic(path.join(outDir, 'manifest.json'), json);
  await writeAtomic(path.join(outDir, 'manifest.json.gz'), gz);
  console.log(`Manifest: ${(json.length / 1e6).toFixed(1)} MB (${(gz.length / 1e6).toFixed(1)} MB gzipped)`);
}

function logProgress(done, total) {
  if (done === total || done % 25 === 0) {
    const pct = ((done / total) * 100).toFixed(0);
    process.stdout.write(`\r  ${done}/${total} (${pct}%)`);
    if (done === total) process.stdout.write('\n');
  }
}

async function main() {
  const opts = parseArgs(process.argv);

  const state = await loadState(opts);
  for (const size of opts.thumbSizes) {
    await fs.mkdir(path.join(opts.output, 'thumbs', String(size)), { recursive: true });
  }

  console.log(`Scanning ${opts.input} (sizes: ${opts.thumbSizes.join(', ')}, album-depth: ${opts.albumDepth})`);
  const files = await walk(opts.input, opts.albumDepth);
  console.log(`Found ${files.length} media files`);
  if (files.length === 0) return;

  const t0 = performance.now();
  let cachedCount = 0, newCount = 0, failCount = 0, skipCount = 0, videoCount = 0;
  const problems = [];

  const results = await pmap(files, async (file) => {
    try {
      const meta = await processOne(file, state, opts);
      if (meta._cached) cachedCount++; else newCount++;
      if (meta.kind === 'video') videoCount++;
      const { _cached, ...clean } = meta;
      return clean;
    } catch (err) {
      const reason = String(err.message).replace(/\s+/g, ' ').slice(0, 300);
      problems.push(`${err.skip ? 'skipped' : 'failed'}\t${file.rel}\t${reason}`);
      if (err.skip) skipCount++;
      else { console.error(`\n! ${file.rel}: ${err.message}`); failCount++; }
      return null;
    }
  }, CONCURRENCY, logProgress);

  const { items: shown, dropped: merged } = dedupe(results.filter(Boolean), opts.albumDepth);
  const items = shown.sort((a, b) => (b.date < a.date ? -1 : 1));
  const seen = new Set(files.map(f => f.rel));
  const orphans = await cleanupOrphans(seen, state, opts);

  await writeManifest(items, opts.output);
  const problemsPath = path.join(opts.output, '.cache', 'problems.tsv');
  await fs.mkdir(path.dirname(problemsPath), { recursive: true });
  await writeAtomic(problemsPath, problems.sort().join('\n') + (problems.length ? '\n' : ''));
  await saveState(state, opts);

  const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(
    `Done in ${elapsed}s: ${items.length} shown, ${merged} merged as other formats of a shown shot; ${newCount} new, ${cachedCount} cached, ` +
    `${failCount} failed, ${skipCount} skipped (empty or not media), ${videoCount} videos, ${orphans} orphans cleaned` +
    (problems.length ? `\nProblem files listed in ${path.join(opts.output, '.cache', 'problems.tsv')}` : '')
  );
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { isUnchanged, dateFromExif, dateFromVideo, dedupe, mergeInFolder, getMediaInfo };
