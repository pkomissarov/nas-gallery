# compact-manifest Specification

## Purpose
Keep the manifest small enough to download and parse quickly on old phones for libraries of ~100k items, without moving any work onto the NAS.

## Requirements

### Requirement: Manifest format v2
The indexer SHALL write `manifest.json` as `{"v": 2, "generated": ISO8601, "count": N, "albums": [album, ...], "items": [row, ...]}` where `albums` is the sorted list of distinct album paths and each `row` is `[id, albumIndex, filename, epochSeconds, width, height]` for photos and `[id, albumIndex, filename, epochSeconds, width, height, durationSeconds]` for videos. Items MUST be ordered newest first. Fields the frontend does not use (camera, ISO, aperture, shutter, focal length, GPS, size) MUST NOT be included.

#### Scenario: Photo row
- **WHEN** the library contains `2024-11_Trip/IMG_1.HEIC` taken 2024-11-17T11:28:08Z, 4284×5712
- **THEN** `albums` contains `2024-11_Trip` and `items` contains `["<id>", <index of 2024-11_Trip>, "IMG_1.HEIC", 1731842888, 4284, 5712]`

#### Scenario: Root-level file
- **WHEN** a file lies directly in the input root
- **THEN** its album is the empty string `""`, which is listed in `albums`

### Requirement: Pre-compressed manifest
Alongside `manifest.json` the indexer SHALL write `manifest.json.gz` with identical content compressed with gzip at maximum level. Both files MUST be written atomically (temporary file + rename) so a deploy never ships a partial manifest.

#### Scenario: Both files present
- **WHEN** an index run completes
- **THEN** `dist/manifest.json` and `dist/manifest.json.gz` exist and gunzipping the latter yields exactly the former

### Requirement: No thumbnail regeneration
Changing the manifest format MUST NOT invalidate the indexer state cache: an incremental run over an unchanged library after upgrading SHALL regenerate no thumbnails and only rewrite the manifest files.

#### Scenario: Upgrade on an indexed library
- **WHEN** the new indexer runs on a library already indexed by the previous version
- **THEN** it reports 0 new items and all items cached, and writes a v2 manifest

### Requirement: Cache survives copies of the library
The indexer SHALL treat a cached file as unchanged when its size is equal and its modification time differs from the cached one by no more than a tolerance (`--mtime-tolerance`, seconds, default 3). Copies of the same library on different filesystems or made by different tools carry slightly different modification times (whole-second truncation, 2-second FAT granularity), and switching the build between such copies MUST NOT regenerate thumbnails for unchanged files. A file whose size differs, or whose time differs by more than the tolerance, SHALL be reprocessed. `--mtime-tolerance 0` restores the exact comparison.

#### Scenario: Same library from another copy
- **WHEN** a file was indexed with mtime `12:00:05.840` and the next run sees the same size with mtime `12:00:05.000`
- **THEN** the file is reported as cached and no thumbnails are written

#### Scenario: Real edit
- **WHEN** the next run sees the same size and an mtime 10 minutes later than the cached one
- **THEN** the file is reprocessed

### Requirement: Frontend reads v1 and v2
The frontend SHALL accept both the v2 format and the previous v1 format (`{"photos": [objects]}`), so the frontend and the manifest can be deployed in either order.

#### Scenario: Old manifest, new frontend
- **WHEN** the new frontend loads a v1 manifest
- **THEN** the gallery renders exactly as before

### Requirement: Serving the compressed copy
The web server examples (Apache, nginx, lighttpd) SHALL serve `manifest.json.gz` with `Content-Encoding: gzip` and `Content-Type: application/json` to requests for `manifest.json` that accept gzip, and the plain file otherwise. The rule MUST NOT compress anything at request time and MUST be scoped to the gallery directory.

#### Scenario: Browser accepting gzip
- **WHEN** a browser requests `/gallery/manifest.json` with `Accept-Encoding: gzip`
- **THEN** the response body is the pre-compressed file, with `Content-Encoding: gzip` and `Content-Type: application/json`

#### Scenario: Client without gzip
- **WHEN** a client requests `/gallery/manifest.json` without `Accept-Encoding: gzip`
- **THEN** the plain `manifest.json` is returned

### Requirement: Paths normalised to NFC
The indexer SHALL use the Unicode NFC form of each relative path for item IDs, album names and filenames in the manifest, regardless of the normalisation the source filesystem reports (macOS can list exFAT names in NFD). When a listed name cannot be opened as listed, the indexer SHALL retry with its NFC form.

#### Scenario: Same library from two copies
- **WHEN** the same library is indexed once from an NFC copy (e.g. ext4 over NFS) and once from a copy macOS lists in NFD
- **THEN** both manifests contain identical IDs, album names and filenames
