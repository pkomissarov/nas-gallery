## Why

Cross-format dedup groups files by basename across the whole album scope (`--album-depth`, by default the first folder level). Phones number files in a loop, so a folder like `_iPhone/<month>/` holds many different photos with the same name in different months. As long as they were all JPG, equal priority kept them all; once one of them became HEIC (or a Live Photo `.MOV` shared a name with a JPG from another month), the indexer treated them as one shot and hid the lower-priority one. On the reference library replacing 879 JPGs with their HEIC originals made 121 photos vanish from the gallery.

## What Changes

- RAW keeps the name rule: hidden by any developed file of its name in the album (Lightroom exports often lack the capture time); its capture time and camera are now read from the RAW itself.
- Photos and videos sharing a basename in different folders of the album are merged into one item **only when they were taken at the same moment** (capture times within 3 s; a whole quarter-hour difference also counts, since EXIF photo times carry no zone while video times are UTC). This covers Live Photo JPG + MOV, a HEIC next to an edited JPG, one photo filed into several folders.
- Files with the same name taken at different times are different photos and are all shown (phones number files in a loop).
- Of one shot, the highest-priority format is shown; equal-priority files are all kept.
- In one folder a shared basename is always one shot, so the best format is kept before indexing (Live Photo motion files and RAWs next to their JPG are not processed at all). Across folders dedup runs after metadata extraction; files in other folders that used to be skipped (e.g. `dng/` RAWs) are indexed once, later runs use the cache.
- A folder-only rule was tried first and rejected: on the reference library it revealed ~5,400 real duplicates (the same photo filed into several topic folders, Live Photo motion files next to stills in another folder).
- **Not included:** content-based duplicate detection.

## Capabilities

### New Capabilities
- `cross-format-dedup`: which files sharing a basename are shown as one item.

### Modified Capabilities
<!-- none: the dedup rule predates the specs -->

## Impact

- `indexer/indexer.js`: dedup runs on extracted metadata (pure function `dedupe`), first run after the upgrade indexes previously skipped files; tests in `tests/indexer.test.js`.
- `README.md`: dedup description.
- Existing galleries: photos hidden by the old rule (same name, different time) appear after the next build; the first build takes longer.
