# media-detection Specification

## Purpose
Index real-world libraries where file extensions lie (HEIC or video saved as `.JPG`, Live Photo motion saved as `.HEIC`), very short clips exist, and a few files are empty or damaged — without losing good files and with damaged ones reported, not silently dropped.

## Requirements

### Requirement: Format detected by content
For items that need processing, the indexer SHALL detect the actual format from the file's leading bytes — JPEG, PNG, GIF, WebP, HEIC/HEIF/AVIF (ISO-BMFF image brands) and video (ISO-BMFF/QuickTime video brands) — and process the item according to that format, regardless of its extension. When the content is not recognised, the extension decides as before. RAW files keep the RAW path.

#### Scenario: HEIC saved as .JPG
- **WHEN** `IMG_2369.JPG` starts with an ISO-BMFF `ftyp` box with brand `heic`
- **THEN** it is decoded with the HEIC decoders and appears in the gallery as a photo

#### Scenario: Live Photo motion saved as .HEIC
- **WHEN** `IMG_E3310.HEIC` starts with `ftyp` brand `qt  `
- **THEN** it is processed as a video (poster frame, duration) and appears in the gallery as a video

### Requirement: HEIC decoder fallback
HEIC/HEIF images SHALL be decoded by ImageMagick and, if that fails, by the platform decoder where available (macOS `sips`), keeping EXIF date and orientation. The item fails only when every decoder fails.

#### Scenario: ImageMagick HEIC module broken
- **WHEN** ImageMagick cannot decode HEIC on the build machine but `sips` can
- **THEN** HEIC items are indexed with correct dimensions, orientation and capture date

### Requirement: Poster for very short clips
If no frame can be extracted at the default poster offset, the indexer SHALL retry with the first frame.

#### Scenario: Clip shorter than the poster offset
- **WHEN** a video is 0.3 s long
- **THEN** its poster is the first frame and the video appears in the gallery

### Requirement: Problem files reported, empty files skipped
Empty (0-byte) media files SHALL be counted as skipped, not failed. Every skipped or failed file SHALL be listed with its reason in `dist/.cache/problems.tsv`, and the run summary SHALL report the counts of failed and skipped files separately.

#### Scenario: Empty and damaged files
- **WHEN** the library contains a 0-byte `.MOV` and a truncated `.jpg` that cannot be decoded
- **THEN** the summary shows 1 skipped and 1 failed, and both appear in `problems.tsv` with their reasons

### Requirement: Zero capture dates ignored
A capture date that is the zero value of its format SHALL be treated as missing: EXIF `0000:00:00 00:00:00` (any date before 1900) and the QuickTime (1904-01-01) or Unix (1970-01-01) zero epoch in video metadata. The indexer SHALL fall back to the next source (`CreateDate` after `DateTimeOriginal`, then the file modification time). Cached items carrying a date before 1900 SHALL be reprocessed on the next run.

#### Scenario: Camera with an unset clock
- **WHEN** a JPEG has `DateTimeOriginal` and `CreateDate` equal to `0000:00:00 00:00:00` and the file was modified on 2008-01-18
- **THEN** the item is dated 2008-01-18, not 1899
