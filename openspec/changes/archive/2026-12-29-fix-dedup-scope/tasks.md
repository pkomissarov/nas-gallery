## 1. Indexer

- [x] 1.1 Dedup on extracted metadata: `dedupe(items, albumDepth)` groups by (album, basename), merges files taken at the same moment (±3 s, or whole quarter hours ±3 s up to 14 h), shows the best format of each shot; files sharing a basename in one folder are merged by priority before indexing (`mergeInFolder`), across folders after indexing by time; verify: unit tests for every scenario (Live Photo pair, one photo in two folders, Lightroom JPG + RAW, zone offset, same name in different months, RAW only, equal-priority copies, different albums)
- [x] 1.2 README: dedup description; verify: matches behaviour
- [x] 1.3 RAW: hidden by a developed file of its name in the album regardless of time; capture time/camera read from the RAW file (preview as fallback), cached RAWs reprocessed once; verify: unit test with a Lightroom export lacking capture time; on the reference library `2014-09_Отпуск_Испания/IMG_6329.jpg` hides `2014-08-21/IMG_6329.DNG`

## 2. Reference library

- [x] 2.1 Rebuild from the USB copy and deploy; verify: done 2026-12-28 — 80,293 items (was 71,865 before the HEIC replacement); of the items visible before only 2 left, both merged copies of one photo; ~8,400 photos and videos hidden by the old name-only rule appeared (checked by sample: same number, other dates; 3,212 of 3,299 new videos longer than 4 s); 474 RAWs with a developed copy hidden again; 20 sampled thumbnails/originals served
