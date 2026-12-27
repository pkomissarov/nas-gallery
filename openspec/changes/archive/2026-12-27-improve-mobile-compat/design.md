## Context

See proposal.md for motivation and specs/ for requirements. Facts that shape the approach:

- The frontend needs every item at load time: the folder tree, the year/month facets and search are computed across the whole library, and the default view is "all photos". Splitting the manifest per album would not reduce the initial download without redesigning the UI, so the size win has to come from the format and from compression.
- Measured on a 49,843-item library: current manifest 17.5 MB (1.7 MB gzipped); compact v2 3.1 MB (0.9 MB gzipped). A 100k library: ~6.8 MB / ~2 MB.
- Typical NAS web servers already have what is needed for static pre-compressed files (Apache `mod_rewrite` + `mod_mime`, nginx `gzip_static`), while on-the-fly `mod_deflate` of a multi-MB JSON costs seconds of CPU on a 650 MHz ARM per request.
- The lightbox already displays WebP derivatives for photos; only the "open original" button points at files the browser may be unable to render.

## Goals / Non-Goals

**Goals:** small, fast-to-parse manifest; zero request-time work on the NAS; no thumbnail regeneration; frontend tolerant of either manifest version; changes stay generic (no installation-specific names).

**Non-Goals:** iOS 12 / no-WebP browsers; transcoding HEVC; a server component; lazy loading of EXIF details (EXIF is simply not shipped for now).

## Decisions

**Array rows + album table (v2).** Repeated keys and repeated album strings are most of the size. Rows are positional arrays; the album string is an index into `albums`; `path` is not stored (it is `album + "/" + filename`, or just `filename` for the root album); the date is epoch seconds (UTC). Alternatives considered: per-album files (does not help the default all-photos view, see Context), binary/columnar formats (needs a decoder; JSON.parse is fast and native everywhere), dropping filename (needed for original URLs and search).

**Normalise in the frontend.** The loader converts v2 rows into the same objects the rest of `app.js` already uses (`{id, album, filename, path, date: ISO string, width, height, kind, duration}`). Everything downstream stays untouched; v1 manifests pass through as-is. Object creation for 100k items costs tens of ms even on old phones.

**Kind derivation.** v2 rows of length 7 are videos; length 6 are photos. RAW files are already indexed as photos by the indexer and stay so.

**gzip -9 at build time, atomic writes.** The indexer writes `manifest.json.tmp` and `manifest.json.gz.tmp`, then renames both. Gzip runs on the build machine (`zlib.gzipSync`, level 9); the NAS only reads a file.

**Serving rules.** Apache: inside the gallery `<Directory>`, `RewriteCond %{HTTP:Accept-Encoding} gzip` + `RewriteCond %{REQUEST_FILENAME}.gz -f` → rewrite `manifest.json` to `manifest.json.gz`; `<Files "manifest.json.gz">` with `ForceType application/json` and `AddEncoding gzip .gz` scoped to that directory; `Header append Vary Accept-Encoding` only `<IfModule mod_headers.c>`. nginx: `gzip_static on;` in the gallery location. lighttpd: conditional URL rewrite + `setenv.add-response-header`. Alternative (on-the-fly `mod_deflate` for JSON) rejected for CPU cost on the target hardware.

**Original button.** A single `isBrowserRenderable(path)` decision by extension. Renderable → `href` + `target=_blank`; otherwise → `href` + `download=<filename>`, download icon, "Download original" label. PhotoSwipe's custom UI element is updated on every `change` event (it already is for the URL).

**Display names.** `displayName(segment)` replaces internal runs of `_` with a single space, preserving leading/trailing underscores. Applied only where text is rendered (tree labels, breadcrumb, `document.title`); `dataset.key`, hash and filters keep raw names.

## Risks / Trade-offs

- [Web server not configured] → still works with the uncompressed v2 (5× smaller than before); README explains the rule.
- [Stale `manifest.json.gz` if someone deploys only `manifest.json`] → both are written by every index run and deployed by the same rsync; the frontend never requests `.gz` explicitly, the server chooses.
- [No `Vary` header without mod_headers] → only matters for shared caches; LAN deployments are unaffected. Documented.
- [Third-party tools reading the old manifest format] → none in the repo; format version field `v` makes future changes explicit.

## Migration Plan

1. Deploy the new frontend (accepts v1 and v2) — safe before reindexing.
2. Run the indexer (incremental: rewrites only the manifest) and deploy dist.
3. Add the serving rule to the web server, `configtest`, graceful reload; verify headers with curl.
Rollback: redeploy the previous frontend and run the previous indexer (state cache is compatible both ways); remove the web server rule.
