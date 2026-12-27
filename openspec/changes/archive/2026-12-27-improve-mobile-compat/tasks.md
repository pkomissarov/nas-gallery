## 1. Indexer

- [x] 1.1 Write manifest v2 (album table, compact rows, newest first, no EXIF fields) with atomic temp+rename; verify: run on a small fixture library and check the structure against the spec (album index, epoch seconds, 6/7-element rows, root album `""`)
- [x] 1.2 Write `manifest.json.gz` (gzip level 9) atomically next to it; verify: gunzip equals `manifest.json`
- [x] 1.3 Keep the state cache compatible; verify: a second run on the same fixture reports 0 new / all cached and rewrites only the manifest files

- [x] 1.4 NFC-normalise relative paths (IDs, albums, filenames), retry NFD-listed names in NFC; verify: an NFD-named fixture file yields the same ID as its NFC twin
- [x] 1.5 HEIC decoder chain (ImageMagick → sips), content sniffing by leading bytes, poster first-frame fallback, empty files skipped, `dist/.cache/problems.tsv`; verify: fixture with HEIC-as-.JPG, video-as-.HEIC, 0.3 s clip, 0-byte file and a truncated JPEG gives every decodable file indexed (HEIC-as-.JPG as photo, video-as-.HEIC and the 0.3 s clip as videos, the truncated JPEG partially decoded), the 0-byte file skipped and listed in problems.tsv; the failed path is exercised by the real library run
- [x] 1.6 mtime tolerance in the cache check (`--mtime-tolerance`, default 3 s, 0 = exact); verify: unit test (tests/indexer.test.js) for sub-second and 2 s differences (cached), larger difference and size change (reprocessed), tolerance 0; the NAS file list checked against the real cache built from the USB copy: misses drop from 28,210 to 1,589 (dates differ by days to years)
- [x] 1.7 Ignore zero capture dates (EXIF `0000:00:00`, QuickTime/Unix zero epochs), fall back to CreateDate → mtime, reprocess cached items dated before 1900; verify: unit tests in tests/indexer.test.js; on the real Nikon COOLPIX L5 file with a zeroed EXIF date the indexer picks 2008-01-18 (was 1899-11-29)

## 2. Frontend

- [x] 2.1 Manifest loader accepting v1 and v2 (normalise v2 rows to the existing item objects); verify: Node test (tests/frontend-helpers.test.js) on the real 49,843-item v1 manifest — v2 normalises to identical values for every field the frontend reads (browser rendering checked in 4.1)
- [x] 2.2 Original button by format (`open` vs `download` with filename, icon, label; i18n ru/en; updates on slide change); verify: in the browser the button for a HEIC slide downloads, for a JPG it opens in a new tab (checked by hand on the reference NAS; the icon colour fix found there is part of this task)
- [x] 2.3 `displayName()` for album segments in tree, breadcrumb and document title, raw names kept in keys/hash; verify: in the browser the tree shows `2024-11 Trip Sochi` for `2024-11_Trip_Sochi` and the hash keeps underscores (checked by hand on the reference NAS)

## 3. Build, examples, docs

- [x] 3.1 `build.sh`: exclude `/manifest.json.gz` from the frontend rsync like `/manifest.json`; verify: build keeps the generated `.gz`
- [x] 3.2 Serving rules in `examples/webserver/apache.conf`, `nginx.conf`, `lighttpd.conf` (scoped, no request-time compression); verify: Apache rule tested live with curl (see 4.2); nginx/lighttpd syntax-checked where available, marked as such
- [x] 3.3 README: manifest format note, pre-compressed serving, original button behaviour, browser support; verify: README matches the behaviour

## 4. Rollout on the reference NAS (manual)

- [x] 4.1 Deploy the new frontend first (v1 manifest still in place); verify: gallery works unchanged
- [x] 4.2 Add the Apache rule on the NAS (backup of the conf, `apache2ctl configtest`, graceful reload); verify: `curl -H 'Accept-Encoding: gzip' -I` shows `Content-Encoding: gzip` + `application/json`, without the header the plain file is served
- [x] 4.3 Full build from the local copy of the library (identical tree, read over USB instead of NFS) after the library restructure, then deploy (writes v2 + .gz, generates thumbnails for renamed/new items); verify: gallery opens, originals open/download, manifest download size ≈2 MB
