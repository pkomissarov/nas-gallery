## Why

The gallery is slow and partly broken on older phones and non-Safari browsers:

- `manifest.json` is 17.5 MB for 50k items and is served **uncompressed** (default Apache `mod_deflate` setups skip `application/json`); it roughly doubles for a 100k library. More than half of it is EXIF fields the frontend never reads.
- The lightbox "open original" button opens HEIC and RAW files in a new tab, where most browsers (anything but Safari 17+ for HEIC, nothing for RAW) cannot display them.
- Album names that follow a `YYYY-MM_Some_Event` folder convention are shown verbatim, with underscores.

## What Changes

- **Compact manifest (format v2):** an album table plus one compact row per item carrying only what the frontend uses (id, album index, filename, date as epoch seconds, width, height, video duration). EXIF stays in the indexer state cache for future features. Roughly 5–6× smaller raw.
- **Pre-compressed manifest:** the indexer also writes `manifest.json.gz` (gzip -9, done once on the build machine). Web server examples (Apache, nginx, lighttpd) serve it to clients that accept gzip, so a 100k library downloads ~2 MB instead of ~38 MB. No compression work on the NAS.
- **Frontend reads v2** (and still accepts the old v1 manifest, so frontend and manifest can be deployed in either order).
- **Original access by format:** for formats browsers can render (JPEG, PNG, WebP, GIF, browser-playable video) the button keeps opening the original; for HEIC/HEIF and RAW it becomes "Download original" (`download` attribute, distinct icon/label).
- **Display names:** underscores in album path segments are rendered as spaces in the folder tree, breadcrumb and page title. URLs, hashes and filters keep the real folder names.
- **Not included:** iOS 12 support (no WebP), HEVC→H.264 transcoding, any server-side component.

## Capabilities

### New Capabilities
- `compact-manifest`: manifest v2 format, pre-compressed copy, frontend compatibility with v1/v2, web server serving rules.
- `original-access`: how the lightbox exposes the original file depending on whether the browser can render it.
- `album-display-names`: human-readable rendering of album folder names.
- `media-detection`: content-based format detection, HEIC decoder fallback, poster fallback for short clips, problem-file report, zero capture dates ignored.

### Modified Capabilities
<!-- none: the repository had no specs before this change -->

## Impact

- `indexer/indexer.js`: manifest writer (v2 + gzip); state cache unchanged → no thumbnail regeneration.
- `frontend/js/app.js`: manifest loader (v1/v2), original button, label rendering; i18n strings.
- `build.sh`: exclude `manifest.json.gz` from the frontend rsync like `manifest.json`.
- `examples/webserver/*.conf`, `README.md`: serving the pre-compressed manifest.
- Deployments: web server config needs the new rule to get the size win; without it everything still works (uncompressed v2 is already ~5× smaller).
